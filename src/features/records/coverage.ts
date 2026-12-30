import type { HomeData } from '../../data/store';
import type { DateString, HomeRecord, HomeSystem, Item, Task } from '../../data/types';
import { addDays, daysBetween, formatDate, parseDateInput, toDateInput } from '../../lib/dates';
import { EXPIRY_WARNING_DAYS } from './labels';

export type CoverState = 'soon' | 'covered' | 'undated' | 'ended';

/** One warranty or insurance policy: a record, or just the end date kept on a home system. */
export interface Cover {
  id: string;
  title: string;
  to: string;
  state: CoverState;
  ends?: DateString;
  record?: HomeRecord;
  /** What it covers, when it's linked to something. */
  system?: HomeSystem;
  item?: Item;
}

const ORDER: CoverState[] = ['soon', 'covered', 'undated', 'ended'];

/** Everything that is or was covered: what ends next comes first, what already ended comes last. */
export function coversFor(data: Pick<HomeData, 'records' | 'systems' | 'items'>, now: number): Cover[] {
  const today = toDateInput(new Date(now));
  const soon = toDateInput(addDays(new Date(now), EXPIRY_WARNING_DAYS));
  const stateOf = (ends?: DateString): CoverState => (!ends ? 'undated' : ends < today ? 'ended' : ends <= soon ? 'soon' : 'covered');

  const covers: Cover[] = data.records
    .filter((r) => r.kind === 'warranty' || r.kind === 'insurance')
    .map((record) => {
      const system = data.systems.find((s) => s.id === record.systemId);
      // A warranty saved without an end date takes the one kept on its system.
      const ends = record.expiresAt ?? (record.kind === 'warranty' ? system?.warrantyExpires : undefined);
      return { id: record.id, title: record.title, to: `/records/${record.id}`, state: stateOf(ends), ends, record, system, item: data.items.find((i) => i.id === record.itemId) };
    });
  for (const system of data.systems) {
    const ends = system.warrantyExpires;
    // The same warranty kept both on the system and as a record is listed once.
    if (!ends || covers.some((c) => c.record?.kind === 'warranty' && c.system?.id === system.id && c.ends === ends)) continue;
    covers.push({ id: `system-${system.id}`, title: `${system.name} warranty`, to: `/property/systems/${system.id}`, state: stateOf(ends), ends, system });
  }
  return covers.sort(
    (a, b) =>
      ORDER.indexOf(a.state) - ORDER.indexOf(b.state) ||
      (a.state === 'ended' ? (b.ends ?? '').localeCompare(a.ends ?? '') : (a.ends ?? '').localeCompare(b.ends ?? '')) ||
      a.title.localeCompare(b.title),
  );
}

/** Every end date in the next so many days: warranties, policies and permits, soonest first. */
export function endingWithin(data: Pick<HomeData, 'records' | 'systems' | 'items'>, now: number, days = EXPIRY_WARNING_DAYS): (Cover & { ends: DateString })[] {
  const today = toDateInput(new Date(now));
  const last = toDateInput(addDays(new Date(now), days));
  const others: Cover[] = data.records
    .filter((r) => r.kind !== 'warranty' && r.kind !== 'insurance')
    .map((record) => ({ id: record.id, title: record.title, to: `/records/${record.id}`, state: 'soon', ends: record.expiresAt, record }));
  return [...coversFor(data, now), ...others]
    .filter((c): c is Cover & { ends: DateString } => Boolean(c.ends && c.ends >= today && c.ends <= last))
    .sort((a, b) => a.ends.localeCompare(b.ends));
}

export const coversOf = (covers: Cover[], subject: { systemId?: string; itemId?: string }) =>
  covers.filter((c) => (subject.systemId && c.system?.id === subject.systemId) || (subject.itemId && c.item?.id === subject.itemId));

/** A warranty to claim on. One without an end date may still run. */
export const canClaim = (cover: Cover) => cover.state !== 'ended' && cover.record?.kind !== 'insurance';

/** "Ends Jan 17, 2027", "Ended Feb 2, 2026" or "No end date". */
export const endsText = (cover: Cover) => (cover.ends ? `${cover.state === 'ended' ? 'Ended' : 'Ends'} ${formatDate(cover.ends)}` : 'No end date');

/** Time left, rounded down so it never promises more than there is. Nothing once it has ended or without a date. */
export function timeLeft(cover: Cover, now: number): { value: number; unit: string } | null {
  if (!cover.ends || cover.state === 'ended') return null;
  const today = toDateInput(new Date(now));
  const days = daysBetween(today, cover.ends);
  if (days <= EXPIRY_WARNING_DAYS) return { value: days, unit: days === 1 ? 'day left' : 'days left' };
  const from = parseDateInput(today);
  const to = parseDateInput(cover.ends);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() - Number(to.getDate() < from.getDate());
  if (months < 24) return { value: months, unit: months === 1 ? 'month left' : 'months left' };
  return { value: Math.floor(months / 12), unit: 'years left' };
}

export function leftText(cover: Cover, now: number): string {
  const left = timeLeft(cover, now);
  if (!left) return cover.state === 'ended' ? 'Ended' : '';
  return left.value === 0 ? 'Last day' : `${left.value} ${left.unit}`;
}

/** The same day some years on; Feb 29 becomes Feb 28. */
export function yearsAfter(start: DateString, years: number): DateString {
  const from = parseDateInput(start);
  const end = new Date(from.getFullYear() + years, from.getMonth(), from.getDate());
  if (end.getMonth() !== from.getMonth()) end.setDate(0);
  return toDateInput(end);
}

const CHECK = 'Warranty check';

/** A job to look it over while a repair is still covered: two weeks before the end, or today if that has passed. `planned` is the one already on the list. */
export function checkJob(cover: Cover, tasks: Task[], now: number): { due: DateString; href: string; planned?: Task } | null {
  const on = cover.system ?? cover.item;
  if (!canClaim(cover) || !cover.ends || !on) return null;
  const today = toDateInput(new Date(now));
  const early = toDateInput(addDays(parseDateInput(cover.ends), -14));
  const due = early < today ? today : early;
  const link = new URLSearchParams({ new: '1', kind: 'repair', name: `${CHECK}: ${on.name}`, due, ...(on.roomId ? { roomId: on.roomId } : {}), [cover.system ? 'systemId' : 'itemId']: on.id });
  return { due, href: `/tasks?${link}`, planned: tasks.find((t) => t.status === 'open' && t.name.startsWith(CHECK) && (cover.system ? t.systemId : t.itemId) === on.id) };
}

const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** The thing a job's name mentions in full ("Fix the dishwasher"), longest name first. Nothing when two share that name. */
export function thingNamed<T extends { name: string }>(text: string, things: T[]): T | undefined {
  const [first, second] = things.filter((t) => words(t.name).trim() && words(text).includes(words(t.name))).sort((a, b) => b.name.length - a.name.length);
  return second && words(second.name) === words(first.name) ? undefined : first;
}

export interface ClaimFact {
  label: string;
  value?: string;
  /** Where to open it, or add it when it's missing. */
  to: string;
}

/** What a warranty company asks for, with where to add whatever is missing. */
export function claimFacts(data: Pick<HomeData, 'records' | 'serviceEvents'>, cover: Cover): ClaimFact[] {
  const on = cover.system ?? cover.item;
  if (!on) return [];
  const isThis = (row: { systemId?: string; itemId?: string }) => (cover.system ? row.systemId === on.id : row.itemId === on.id);
  const page = cover.system ? `/property/systems/${on.id}` : `/property/items/${on.id}`;
  const edit = `${page}?edit=1`;
  const car = cover.item?.car;
  const model = car ? on.name : [on.brand, on.model].filter(Boolean).join(' ') || undefined;
  const read = car?.readings.at(-1);
  const bought = cover.item?.purchaseDate ?? cover.system?.installDate;
  const boughtText = bought ? formatDate(bought) : cover.system?.installYear ? String(cover.system.installYear) : undefined;
  const receipt = data.records.find((r) => (r.kind === 'receipt' || r.kind === 'invoice') && isThis(r));
  // Some warranties need proof of upkeep, so the last service is included when there is one.
  const serviced = data.serviceEvents.filter(isThis).map((e) => e.date).sort().pop();
  return [
    { label: car ? 'Car' : 'Brand and model', value: model, to: model ? page : edit },
    { label: car ? 'VIN' : 'Serial number', value: on.serial, to: on.serial ? page : edit },
    { label: cover.system ? 'Install date' : 'Purchase date', value: boughtText, to: boughtText ? page : edit },
    { label: 'Receipt', value: receipt?.title, to: receipt ? `/records/${receipt.id}` : `/records?${new URLSearchParams({ new: 'receipt', [cover.system ? 'systemId' : 'itemId']: on.id })}` },
    ...(read ? [{ label: 'Mileage', value: `${read.miles.toLocaleString('en-US')} on ${formatDate(read.at)}`, to: page }] : []),
    ...(serviced ? [{ label: 'Last serviced', value: formatDate(serviced), to: page }] : []),
  ];
}

/** Who to contact: whoever the warranty or policy names, or else the contractor who looks after what a warranty covers. */
export function claimContact(data: Pick<HomeData, 'records'>, { record, system, item }: Cover): { name?: string; phone?: string; email?: string } {
  const contractor = data.records.find((r) => r.id === (system ?? item)?.contractorId);
  if (record?.kind !== 'insurance' && !record?.phone && !record?.email && (contractor?.phone || contractor?.email)) return { name: contractor.title, phone: contractor.phone, email: contractor.email };
  return { name: record?.vendor, phone: record?.phone, email: record?.email };
}

/** The claim as a message. It only says what the homeowner saved or typed. */
export function claimText(cover: Cover, facts: ClaimFact[], problem: string): string {
  const on = cover.system ?? cover.item;
  return [
    `Warranty claim: ${on?.name ?? cover.title}`,
    `Problem: ${problem.trim()}`,
    [
      ...facts.filter((f) => f.value && f.label !== 'Receipt').map((f) => `${f.label}: ${f.value}`),
      `Warranty: ${cover.title}${cover.ends ? `, ends ${formatDate(cover.ends)}` : ''}`,
      facts.some((f) => f.label === 'Receipt' && f.value) ? 'I have the receipt.' : null,
    ]
      .filter(Boolean)
      .join('\n'),
    'Please tell me what you need from me to get this repaired.',
  ].join('\n\n');
}
