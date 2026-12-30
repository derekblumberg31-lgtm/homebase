import { isBelonging } from '../property/labels';
import type { HomeData } from '../../data/store';
import type { Item } from '../../data/types';

export interface BelongingsRoom {
  room: string;
  items: Item[];
  total: number;
}

export interface Belongings {
  rooms: BelongingsRoom[];
  count: number;
  total: number;
  /** How many have no value, so the total is never read as complete. */
  unvalued: number;
}

/** Home Inventory by room for an insurer. Keys and cars are never included: a car has a policy of its own. */
export function belongingsFor(data: HomeData): Belongings {
  const items = data.items.filter(isBelonging).sort((a, b) => a.name.localeCompare(b.name));
  const sum = (list: Item[]) => list.reduce((n, i) => n + (i.value ?? 0), 0);
  const known = new Set(data.rooms.map((r) => r.id));
  const groups = [
    ...[...data.rooms].sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ room: r.name, items: items.filter((i) => i.roomId === r.id) })),
    { room: 'Not in a room', items: items.filter((i) => !i.roomId || !known.has(i.roomId)) },
  ];
  return {
    rooms: groups.filter((g) => g.items.length).map((g) => ({ ...g, total: sum(g.items) })),
    count: items.length,
    total: sum(items),
    unvalued: items.filter((i) => i.value == null).length,
  };
}
