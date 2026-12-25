import type { HomeData } from '../../data/store';
import type { HomeRecord } from '../../data/types';
import { CONTACT_ROLES, contactsFor, noGas, otherContacts, SHUTOFFS, shutoffLocation } from '../safety/safety';

/** The note that holds the instructions is found by this exact title, the way What to buy is. */
export const SITTER_TITLE = 'For a house sitter';

export type SitterPart = 'address' | 'shutoffs' | 'contacts' | 'instructions';

export interface SitterSection {
  part: SitterPart;
  title: string;
  rows: { label?: string; value: string }[];
}

export function findSitterNote(records: HomeRecord[]): HomeRecord | undefined {
  return records.find((r) => r.kind === 'note' && r.title.trim().toLowerCase() === SITTER_TITLE.toLowerCase());
}

/** What a sitter can be given, from what's saved. Parts with nothing saved are left out, never filled in. */
export function sitterSections(data: HomeData): SitterSection[] {
  const seen = new Set<string>();
  const contacts = [
    ...CONTACT_ROLES.filter(({ role }) => role !== 'insurer').flatMap(({ role, label }) =>
      contactsFor(data, role)
        .filter((c) => c.phone && !seen.has(c.id) && seen.add(c.id))
        .map((c) => ({ label, value: `${c.title}, ${c.phone}` })),
    ),
    ...otherContacts(data).map((c) => ({ label: c.vendor, value: `${c.title}, ${c.phone}` })),
  ];
  const sections: SitterSection[] = [
    { part: 'instructions', title: 'Instructions', rows: (findSitterNote(data.records)?.notes ?? '').split(/\r?\n/).filter((l) => l.trim()).map((value) => ({ value: value.trim() })) },
    { part: 'address', title: 'Address', rows: data.property?.address ? [{ value: data.property.address }] : [] },
    {
      part: 'shutoffs',
      title: 'Where to turn things off',
      rows: SHUTOFFS.flatMap(({ id, label }) => {
        const where = id === 'gas-shutoff' && noGas(data) ? undefined : shutoffLocation(data, id);
        return where ? [{ label, value: where }] : [];
      }),
    },
    { part: 'contacts', title: 'Who to call', rows: contacts },
  ];
  return sections.filter((s) => s.rows.length > 0);
}

/** The same sheet as plain text, for a message. */
export function sitterText(name: string, emergency: string, sections: SitterSection[]): string {
  return [name, emergency, ...sections.map((s) => [s.title, ...s.rows.map((r) => (r.label ? `${r.label}: ${r.value}` : r.value))].join('\n'))].join('\n\n');
}
