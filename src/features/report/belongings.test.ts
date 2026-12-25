import { expect, it } from 'vitest';
import { emptyData } from '../../data/store';
import type { Item, Room } from '../../data/types';
import { belongingsFor } from './belongings';

const item = (over: Partial<Item>): Item => ({ id: over.name!, kind: 'electronics', name: '', photos: [], createdAt: '', updatedAt: '', ...over });

it('groups by room with totals, counts missing values, and leaves keys out', () => {
  const result = belongingsFor({
    ...emptyData(),
    rooms: [{ id: 'l', name: 'Living room', createdAt: '' }, { id: 'e', name: 'Empty', createdAt: '' }] as Room[],
    items: [item({ name: 'TV', roomId: 'l', value: 900 }), item({ name: 'Lamp', roomId: 'l' }), item({ name: 'Drill', roomId: 'deleted-room', value: 0 }), item({ name: 'Front key', kind: 'key', value: 5 })],
  });
  expect(result.rooms.map((r) => [r.room, r.items.map((i) => i.name), r.total])).toEqual([['Living room', ['Lamp', 'TV'], 900], ['Not in a room', ['Drill'], 0]]);
  expect(result).toMatchObject({ count: 3, total: 900, unvalued: 1 });
});
