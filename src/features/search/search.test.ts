import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord, HomeSystem, Item, Room, ServiceEvent, Task } from '../../data/types';
import { matches, searchHome } from './search';

const home = {
  ...emptyData(),
  rooms: [{ id: 'den', name: 'Den', notes: 'Walls: Pale Oak\nTrim: White Dove', createdAt: '' }] as Room[],
  tasks: [{ id: 't', name: 'Furnace filter', location: 'Hallway', status: 'open' }, { id: 'old', name: 'Furnace repair', location: '', status: 'done' }] as Task[],
  systems: [{ id: 's', kind: 'heating', name: 'Trane', serial: 'AB12' }] as HomeSystem[],
  records: [{ id: 'r', kind: 'warranty', title: 'Furnace cover', vendor: 'Trane', fileIds: [] as string[] }] as HomeRecord[],
  items: [{ id: 'k', kind: 'key', name: 'Front door', photos: [] as string[] }] as Item[],
  serviceEvents: Array.from({ length: 8 }, (_, i) => ({ id: `e${i}`, date: `2026-0${i + 1}-01`, title: 'Furnace filter', createdAt: '' })) as ServiceEvent[],
} satisfies HomeData;
const labels = (q: string) => searchHome(home, q).map((g) => g.label);

describe('searchHome', () => {
  it('finds open tasks, records and only the five latest history entries', () => {
    const groups = searchHome(home, 'FURNACE');
    expect(groups.map((g) => g.label)).toEqual(['Tasks', 'Records', 'Latest service history']);
    expect(groups[0].hits.map((h) => h.id)).toEqual(['t']);
    expect(groups[2].hits.map((h) => h.id)).toEqual(['e7', 'e6', 'e5', 'e4', 'e3']);
  });
  it('needs every word, in any field, and says which note line matched', () => {
    expect(labels('trane warranty')).toEqual(['Records']);
    expect(labels('trane banana')).toEqual([]);
    expect(searchHome(home, 'dove')[0].hits[0]).toMatchObject({ title: 'Den', sub: 'Trim: White Dove', to: '/property/rooms/den' });
  });
  it('sends keys to their own page and finds a system by kind or serial', () => {
    expect(searchHome(home, 'door')[0].hits[0].to).toBe('/property/keys/k');
    expect(labels('heating')).toEqual(['Home Systems']);
    expect(labels('ab12')).toEqual(['Home Systems']);
    expect(labels('  ')).toEqual([]);
  });

  const bosch = {
    ...emptyData(),
    rooms: [{ id: 'k', name: 'Kitchen', createdAt: '' }, { id: 'kids', name: 'Kid’s bathroom', createdAt: '' }] as Room[],
    items: [
      { id: 'dish', kind: 'appliance', name: 'Dishwasher', brand: 'Bosch', model: 'SHPM65Z55N', serial: 'FD990312345', roomId: 'k', photos: [] as string[] },
      { id: 'key', kind: 'key', name: 'Shed', notes: 'Back gate too', photos: [] as string[], key: { keyway: 'KW1', blank: '66' } },
    ] as Item[],
    systems: [{ id: 'heat', kind: 'heating', name: 'Gas furnace', brand: 'Carrier', contractorId: 'pro', warrantyExpires: '2027-10-04' }] as HomeSystem[],
    records: [
      { id: 'cover', kind: 'warranty', title: 'Extended cover', itemId: 'dish' },
      { id: 'pro', kind: 'contractor', title: 'Peña Heating & Air', phone: '555-0142' },
      { id: 'off', kind: 'note', title: 'Main water shut-off', notes: 'Front wall. Behind the paint shelves.' },
      { id: 'heater', kind: 'manual', title: 'Water heater manual' },
      { id: 'manual', kind: 'manual', title: 'Dishwasher manual' },
    ] as HomeRecord[],
    tasks: [{ id: 'drain', name: 'Not draining', location: '', roomId: 'k', itemId: 'dish', status: 'open' }] as Task[],
    serviceEvents: [{ id: 'visit', date: '2026-01-02', title: 'Pump replaced', itemId: 'dish', createdAt: '' }] as ServiceEvent[],
  } satisfies HomeData;
  const found = (q: string) => searchHome(bosch, q).flatMap((g) => g.hits.map((h) => h.id));

  it('finds what is linked to a thing by its brand, model or serial number, and says why', () => {
    for (const q of ['bosch', 'shpm65', 'fd990312345']) expect(found(q)).toEqual(['drain', 'cover', 'dish', 'visit']);
    expect(searchHome(bosch, 'bosch')[1].hits[0].sub).toBe('Warranty · Bosch Dishwasher SHPM65Z55N');
    expect(found('carrier')).toEqual(['pro', 'heat']);
    // Records lists this one as "Gas furnace warranty".
    expect(found('furnace warranty')).toEqual(['heat']);
  });
  it('finds a job by its room, and a key by its code and what it opens', () => {
    expect(found('kitchen')).toEqual(['k', 'drain', 'dish']);
    expect(['kw1', '66', 'gate'].map(found)).toEqual([['key'], ['key'], ['key']]);
  });
  it('puts the exact name first, then names that start with the words, names that have them, and the rest', () => {
    expect(found('water')).toEqual(['heater', 'off']);
    expect(found('dishwasher')).toEqual(['dish', 'manual', 'cover', 'drain', 'visit']);
    expect(found('heater water')).toEqual(['heater']);
    expect(found('p')[0]).toBe('pro');
  });
  it('ignores case, accents and punctuation', () => {
    for (const q of ['Kid’s', 'kid\'s', 'KIDS']) expect(found(q)).toEqual(['kids']);
    expect(['pena', '5550142', 'heating & air', 'shutoff'].map((q) => found(q)[0])).toEqual(['pro', 'pro', 'pro', 'off']);
    expect(searchHome(bosch, 'paint')[0].hits[0].sub).toBe('Household note · Behind the paint shelves.');
    expect(['\'', 'zebra'].map(found)).toEqual([[], []]);
    expect(matches('kids desk', ['Desk', undefined, 'Kid’s room'])).toBe(true);
  });
});
