import type { HomeData, HomeStore } from '../../data/store';
import type { HomeRecord } from '../../data/types';
import { TRADE_WORDS, type Trade } from '../assistant/guides';
import { STARTER_STEPS, type StarterStepId } from '../home/starter';
import { saveLocation } from '../home/starterActions';

/** The three places to turn something off, using the Health Check step ids. */
export const SHUTOFFS: { id: StarterStepId; label: string }[] = [
  { id: 'water-shutoff', label: 'Main water shutoff' },
  { id: 'gas-shutoff', label: 'Gas shutoff' },
  { id: 'electrical-panel', label: 'Electrical panel' },
];

/** "Main water shut-off" and "Water shutoff valve" are the same place. "Water shutoff for the hose" is not. */
const placeName = (title: string) => title.toLowerCase().replace(/[^a-z]/g, '').replace(/^main|valve$/g, '');

/** The household note that holds a shutoff or panel location: the one saveLocation writes, else one titled by hand. */
export function shutoffRecord(data: HomeData, id: StarterStepId): HomeRecord | undefined {
  const def = STARTER_STEPS.find((s) => s.id === id);
  if (def?.action.type !== 'locate') return undefined;
  const title = def.action.noteTitle;
  const notes = data.records.filter((r) => r.kind === 'note');
  return notes.find((r) => r.title.toLowerCase().startsWith(title.toLowerCase())) ?? notes.find((r) => placeName(r.title) === placeName(title));
}

/**
 * Saves where a shutoff or the panel is, with its photos. Returns undo. saveLocation only knows its own title, so a
 * note titled by hand gets that title first: a second note would share its photos, and Undo would delete them.
 */
export async function saveShutoff(store: HomeStore, id: StarterStepId, where: string, fileIds: string[]) {
  const record = shutoffRecord(store.getSnapshot(), id);
  const def = STARTER_STEPS.find((s) => s.id === id);
  if (record && def?.action.type === 'locate' && !record.title.toLowerCase().startsWith(def.action.noteTitle.toLowerCase())) {
    await store.put('records', { ...record, title: def.action.noteTitle });
  }
  return saveLocation(store, id, where, { fileIds });
}

/**
 * Where the homeowner said a shutoff or panel is. The note in Records wins when it exists, so an
 * edit made there is what Homie shows; the Health Check step's copy is only the fallback.
 */
export function shutoffLocation(data: HomeData, id: StarterStepId): string | undefined {
  return shutoffRecord(data, id)?.notes || data.settings.healthSteps?.[id]?.note || undefined;
}

export type ContactRole = 'plumber' | 'electrician' | 'hvac' | 'mechanic' | 'insurer' | 'car-insurer';

/** Who to ring about the home, by role. A trade role finds contractor records; the insurer finds insurance records. */
export const CONTACT_ROLES: { role: ContactRole; label: string }[] = [
  { role: 'plumber', label: 'Plumber' },
  { role: 'electrician', label: 'Electrician' },
  { role: 'hvac', label: 'Heating and cooling' },
  { role: 'insurer', label: 'Home insurance' },
];

/** The trade name a new contact for this role starts with. Only trades have one. */
export const ROLE_VENDOR: Partial<Record<ContactRole, string>> = { plumber: 'Plumber', electrician: 'Electrician', hvac: 'HVAC' };

/** A policy for a car: linked to one, or named for one. "Home and auto" is for both. */
export function policyFor(record: HomeRecord, data: HomeData): { home: boolean; car: boolean } {
  const words = `${record.title} ${record.vendor ?? ''}`;
  const car = data.items.some((i) => i.car && i.id === record.itemId) || /\b(cars?|autos?(?![- ]owners)|automobiles?|vehicles?|trucks?)\b/i.test(words);
  return { car, home: !car || /\b(home|homeowners?.?s?|house|renters?|condo|dwelling)\b/i.test(words) };
}

/** Saved contacts for a role, ones with a phone number first, then the most recently updated. */
export function contactsFor(data: HomeData, role: ContactRole): HomeRecord[] {
  const matches =
    role === 'insurer' || role === 'car-insurer'
      ? data.records.filter((r) => r.kind === 'insurance' && policyFor(r, data)[role === 'insurer' ? 'home' : 'car'])
      : data.records.filter((r) => r.kind === 'contractor' && TRADE_WORDS[role as Trade].test([r.vendor, r.title, r.notes].filter(Boolean).join(' ')));
  return [...matches].sort((a, b) => Number(Boolean(telHref(b.phone))) - Number(Boolean(telHref(a.phone))) || b.updatedAt.localeCompare(a.updatedAt));
}

/** Anyone else saved with a number: a neighbor, a locksmith. */
export function otherContacts(data: HomeData): HomeRecord[] {
  const placed = new Set(CONTACT_ROLES.flatMap(({ role }) => contactsFor(data, role).map((c) => c.id)));
  return data.records.filter((r) => r.kind === 'contractor' && r.phone && !placed.has(r.id)).sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * `tel:` plus the digits (and a leading +) of the main number, or nothing when it can't be dialled safely.
 * An extension (ext, x, #) or anything after a comma or semicolon is dropped, never joined onto the number.
 * Letters, a stray +, or fewer than 3 or more than 15 digits give nothing, so the number shows as text instead of dialling the wrong one.
 */
export function telHref(phone: string | undefined): string | undefined {
  if (!phone) return undefined;
  const main = phone.replace(/\s*(ext\b|extension\b|x|#|,|;).*$/i, '').trim();
  if (!/^\+?[\d\s().\-\u2013]+$/.test(main)) return undefined;
  const digits = main.replace(/\D/g, '');
  if (digits.length < 3 || digits.length > 15) return undefined;
  return `tel:${main.startsWith('+') ? '+' : ''}${digits}`;
}

/** True when this home has no gas, so there is no gas shutoff to save. */
export function noGas(data: HomeData): boolean {
  return data.settings.hasGas === false || data.settings.healthSteps?.['gas-shutoff']?.state === 'not-applicable';
}

export function emergencyLine(data: HomeData): string {
  return `In an emergency, call 911 first.${noGas(data) ? '' : ' If you smell gas, leave the home and call from outside.'}`;
}

/** How many of the shutoffs that apply to this home have a saved location. */
export function shutoffProgress(data: HomeData): { saved: number; total: number } {
  const applicable = SHUTOFFS.filter((s) => s.id !== 'gas-shutoff' || !noGas(data));
  return { saved: applicable.filter((s) => shutoffLocation(data, s.id)).length, total: applicable.length };
}
