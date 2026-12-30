import { describe, expect, it } from 'vitest';
import { emptyData } from '../../data/store';
import type { HomeRecord, HomeSystem, Item, Task } from '../../data/types';
import { checkJob, claimContact, claimFacts, claimText, coversFor, coversOf, endingWithin, leftText, thingNamed, yearsAfter } from './coverage';

const at = '2026-12-24T09:00:00.000Z';
const now = new Date(2026, 11, 24, 9).getTime();
const record = (id: string, over: Partial<HomeRecord>): HomeRecord => ({ id, kind: 'warranty', title: id, fileIds: [], createdAt: at, updatedAt: at, ...over });
const system = (id: string, over: Partial<HomeSystem>): HomeSystem => ({ id, kind: 'water-heater', name: 'Water heater', createdAt: at, updatedAt: at, ...over });
const item = (id: string, over: Partial<Item>): Item => ({ id, kind: 'appliance', name: 'Dishwasher', photos: [], createdAt: at, updatedAt: at, ...over });

describe('coversFor', () => {
  it('puts what ends next first and what already ended last, with systems included', () => {
    const data = {
      ...emptyData(),
      systems: [system('heater', { warrantyExpires: '2027-01-17' })],
      records: [
        record('old', { expiresAt: '2026-02-02' }),
        record('older', { expiresAt: '2025-02-02' }),
        record('undated', {}),
        record('later', { expiresAt: '2031-01-01' }),
        record('receipt', { kind: 'receipt' }),
      ],
    };
    expect(coversFor(data, now).map((c) => [c.title, c.state, leftText(c, now)])).toEqual([
      ['Water heater warranty', 'soon', '24 days left'],
      ['later', 'covered', '4 years left'],
      ['undated', 'undated', ''],
      ['old', 'ended', 'Ended'],
      ['older', 'ended', 'Ended'],
    ]);
  });

  it('lists a warranty once when it is on the system and in a record, even if the record has no date', () => {
    const systems = [system('heater', { warrantyExpires: '2027-01-17' })];
    for (const expiresAt of ['2027-01-17', undefined]) {
      const covers = coversFor({ ...emptyData(), systems, records: [record('doc', { systemId: 'heater', expiresAt })] }, now);
      expect(covers).toHaveLength(1);
      expect(covers[0]).toMatchObject({ id: 'doc', ends: '2027-01-17', state: 'soon' });
    }
  });

  it('never rounds the time left up', () => {
    const left = (expiresAt: string) => leftText(coversFor({ ...emptyData(), records: [record('w', { expiresAt })] }, now)[0], now);
    expect([left('2026-12-24'), left('2026-12-25'), left('2027-02-22'), left('2027-03-23'), left('2028-12-23'), left('2028-12-24')]).toEqual(['Last day', '1 day left', '60 days left', '2 months left', '23 months left', '2 years left']);
  });
});

describe('endingWithin', () => {
  it('counts systems and permits too, soonest first, and leaves out what already ended', () => {
    const data = {
      ...emptyData(),
      systems: [system('heater', { warrantyExpires: '2027-01-17' })],
      records: [record('permit', { kind: 'permit', expiresAt: '2027-01-02' }), record('old', { expiresAt: '2026-12-01' }), record('later', { expiresAt: '2027-06-01' })],
    };
    expect(endingWithin(data, now).map((c) => c.title)).toEqual(['permit', 'Water heater warranty']);
  });

  it('keeps one 60-day window: today and the last day are in, the days either side are out', () => {
    const ends = (expiresAt: string) => endingWithin({ ...emptyData(), records: [record('w', { expiresAt })] }, now).length;
    expect(['2026-12-23', '2026-12-24', '2027-02-22', '2027-02-23'].map(ends)).toEqual([0, 1, 1, 0]);
  });
});

describe('claimContact', () => {
  const systems = [system('heater', { contractorId: 'c' })];
  const contractor = record('c', { kind: 'contractor', title: 'Reyes Plumbing', phone: '555-0100' });
  const contactOf = (over: Partial<HomeRecord>) => {
    const data = { ...emptyData(), systems, records: [contractor, record('w', { systemId: 'heater', expiresAt: '2027-01-17', vendor: 'Rheem', ...over })] };
    return claimContact(data, coversFor(data, now)[0]);
  };

  it('uses the warranty’s own contact, then the contractor for what it covers', () => {
    expect(contactOf({ email: 'claims@example.com' })).toEqual({ name: 'Rheem', phone: undefined, email: 'claims@example.com' });
    expect(contactOf({})).toEqual({ name: 'Reyes Plumbing', phone: '555-0100', email: undefined });
  });

  it('never sends an insurance claim to the contractor', () => {
    expect(contactOf({ kind: 'insurance' })).toEqual({ name: 'Rheem', phone: undefined, email: undefined });
  });
});

describe('yearsAfter', () => {
  it('keeps the day, and turns Feb 29 into Feb 28', () => {
    expect([yearsAfter('2026-03-03', 2), yearsAfter('2024-02-29', 1), yearsAfter('2024-02-29', 4)]).toEqual(['2028-03-03', '2025-02-28', '2028-02-29']);
  });
});

describe('checkJob', () => {
  const dish = item('dish', {});
  const cover = (expiresAt: string) => coversFor({ ...emptyData(), items: [dish], records: [record('w', { itemId: 'dish', expiresAt })] }, now)[0];
  it('falls two weeks before the end, never in the past, and stops once it has ended', () => {
    expect(checkJob(cover('2027-06-30'), [], now)?.due).toBe('2027-06-16');
    expect(checkJob(cover('2026-12-30'), [], now)?.due).toBe('2026-12-24');
    expect(checkJob(cover('2026-12-01'), [], now)).toBeNull();
  });

  it('finds the check already planned for the same thing, and not another job or one that is done', () => {
    const planned = (over: Partial<Task>) => checkJob(cover('2027-06-30'), [{ id: 't', name: 'Warranty check: Dishwasher', status: 'open', itemId: 'dish', ...over } as Task], now)?.planned?.id;
    expect([planned({}), planned({ name: 'Fix the dishwasher' }), planned({ itemId: 'oven' }), planned({ status: 'done' })]).toEqual(['t', undefined, undefined, undefined]);
  });
});

describe('thingNamed', () => {
  const named = (text: string, ...names: string[]) => thingNamed(text, names.map((name) => ({ name })))?.name;
  it('finds what a job is for by its whole name, the longest one first', () => {
    expect(named('Fix the dishwasher door', 'Washer', 'Dishwasher')).toBe('Dishwasher');
    expect(named('Water heater is leaking', 'Heater', 'Water heater')).toBe('Water heater');
    expect(named('Clean the fans', 'Fan')).toBeUndefined();
    expect(named('Fix the fan', 'Fan', 'fan')).toBeUndefined();
  });
});

describe('a claim', () => {
  const data = {
    ...emptyData(),
    items: [item('dish', { brand: 'Bosch', model: 'SHP65', purchaseDate: '2025-03-03' }), item('fridge', { name: 'Refrigerator' })],
    records: [record('w', { title: 'Dishwasher warranty', itemId: 'dish', expiresAt: '2027-03-03' }), record('r', { kind: 'receipt', title: 'Bosch receipt', itemId: 'dish' }), record('other', { kind: 'receipt', itemId: 'fridge' })],
  };
  const cover = coversOf(coversFor(data, now), { itemId: 'dish' })[0];

  it('says what is saved and points to what is missing', () => {
    const facts = claimFacts(data, cover);
    expect(facts.map((f) => [f.label, f.value])).toEqual([['Brand and model', 'Bosch SHP65'], ['Serial number', undefined], ['Purchase date', 'Mar 3, 2025'], ['Receipt', 'Bosch receipt']]);
    expect(facts[1].to).toBe('/property/items/dish?edit=1');
    expect(facts[0].to).toBe('/property/items/dish');
  });

  it('writes only facts the homeowner saved', () => {
    const text = claimText(cover, claimFacts(data, cover), ' Leaks at the door ');
    expect(text).toContain('Warranty claim: Dishwasher\n\nProblem: Leaks at the door\n\nBrand and model: Bosch SHP65');
    expect(text).toContain('Warranty: Dishwasher warranty, ends Mar 3, 2027');
    expect(text).toContain('I have the receipt.');
    expect(text).not.toContain('Serial');
  });
});
