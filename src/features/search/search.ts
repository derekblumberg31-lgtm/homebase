import type { HomeData } from '../../data/store';
import { keyCode, keyKind } from '../../engine/keys/keyInfo';
import { formatDate } from '../../lib/dates';
import { ITEM_KIND_LABEL, SYSTEM_LABEL } from '../property/labels';
import { RECORD_KIND_LABEL } from '../records/labels';

export interface SearchHit {
  id: string;
  title: string;
  sub?: string;
  to: string;
  /** Lower is better: the exact name, a name that starts with the words, a name that has them all, then the rest. */
  rank: number;
}

export interface SearchGroup {
  label: string;
  hits: SearchHit[];
}

const HISTORY_SHOWN = 5;

/** Case, accents and punctuation don't count: "kids" finds "Kid’s", "wifi" finds "Wi-Fi", "5550142" finds "555-0142". */
const fold = (text: string) => text.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim().replace(/\s+/g, ' ');

/** True when every word typed is somewhere in the fields, in any order. */
export function matches(query: string, fields: (string | undefined)[]): boolean {
  const all = fold(fields.filter(Boolean).join('\n'));
  return fold(query).split(' ').every((word) => all.includes(word));
}

/** Everything in the home that has all the words typed, grouped by where it lives, best matches first. */
export function searchHome(data: HomeData, query: string): SearchGroup[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const roomName = (id?: string) => data.rooms.find((r) => r.id === id)?.name;
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

  /** One entry, or nothing. `more` is searched too, and each line or sentence of it that matched is shown so the hit explains itself. */
  function hit(id: string, to: string, title: string, detail: string, more: (string | undefined)[] = []): SearchHit[] {
    const name = fold(title);
    const shown = `${name}\n${fold(detail)}`;
    const lines = more.flatMap((text) => (text ?? '').split(/\r?\n|[.!?]\s+/));
    const why = words.filter((w) => !shown.includes(w)).map((w) => lines.find((line) => fold(line).includes(w))?.trim());
    if (why.includes(undefined)) return [];
    const typed = words.join(' ');
    const rank = name === typed ? 0 : name.startsWith(typed) ? 1 : words.every((w) => name.includes(w)) ? 2 : 3;
    return [{ id, to, title, sub: join(detail, ...new Set(why)) || undefined, rank }];
  }

  /** The belongings and systems a job, record or visit is for, or that a contractor looks after. */
  const linked = (row: { itemId?: string; systemId?: string }, contractorId?: string) =>
    [...data.items, ...data.systems]
      .filter((thing) => thing.id === row.itemId || thing.id === row.systemId || (contractorId && thing.contractorId === contractorId))
      .flatMap((thing) => [[thing.brand, thing.name, thing.model].filter(Boolean).join(' '), thing.serial && `${thing.name} ${thing.serial}`]);

  const bestFirst = (hits: SearchHit[]) => hits.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
  const best = (group: SearchGroup) => Math.min(...group.hits.map((h) => h.rank));

  return [
    {
      label: 'Tasks',
      hits: bestFirst(data.tasks.filter((t) => t.status === 'open').flatMap((t) => hit(t.id, `/tasks/${t.id}`, t.name, t.location || (roomName(t.roomId) ?? ''), [roomName(t.roomId), t.notes, ...linked(t)]))),
    },
    {
      label: 'Records',
      hits: bestFirst(data.records.flatMap((r) => hit(r.id, `/records/${r.id}`, r.title, join(RECORD_KIND_LABEL[r.kind], r.vendor), [r.phone, r.email, r.notes, ...linked(r, r.id)]))),
    },
    {
      label: 'Home Systems',
      hits: bestFirst(
        data.systems.flatMap((s) =>
          hit(s.id, `/property/systems/${s.id}`, s.name, join([s.brand, s.model].filter(Boolean).join(' '), roomName(s.roomId) ?? s.location), [
            SYSTEM_LABEL[s.kind],
            s.serial,
            s.notes,
            // Records lists a warranty kept on its system, so it's found by that word too.
            s.warrantyExpires && `Warranty until ${formatDate(s.warrantyExpires)}`,
          ]),
        ),
      ),
    },
    {
      label: 'Home Inventory',
      hits: bestFirst(
        data.items.flatMap((i) =>
          i.kind === 'key' || i.kind === 'vehicle' ? [] : hit(i.id, `/property/items/${i.id}`, i.name, join([i.brand, i.model].filter(Boolean).join(' '), roomName(i.roomId)), [ITEM_KIND_LABEL[i.kind], i.serial, i.notes]),
        ),
      ),
    },
    {
      label: 'Cars',
      hits: bestFirst(data.items.flatMap((i) => (i.kind === 'vehicle' ? hit(i.id, `/property/items/${i.id}`, i.name, [i.brand, i.model].filter(Boolean).join(' '), ['Car', i.serial && `VIN ${i.serial}`, i.notes]) : []))),
    },
    {
      label: 'Keys and Locks',
      hits: bestFirst(data.items.flatMap((i) => (i.kind === 'key' ? hit(i.id, `/property/keys/${i.id}`, i.name, join(i.brand, keyCode(i)), [keyKind(i), i.key?.blank, i.notes]) : []))),
    },
    { label: 'Rooms', hits: bestFirst(data.rooms.flatMap((r) => hit(r.id, `/property/rooms/${r.id}`, r.name, r.floor ?? '', [r.notes]))) },
    {
      label: 'Latest service history',
      hits: [...data.serviceEvents]
        .sort((a, b) => b.date.localeCompare(a.date))
        .flatMap((e) => hit(e.id, '/records/service-history', e.title, join(formatDate(e.date), e.provider), [e.notes, ...linked(e)]))
        .slice(0, HISTORY_SHOWN),
    },
  ]
    .filter((group) => group.hits.length > 0)
    .sort((a, b) => best(a) - best(b));
}
