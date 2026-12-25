import { expect, it } from 'vitest';
import { emptyData } from '../../data/store';
import type { HomeSystem } from '../../data/types';
import { replacementPlan } from './replacements';

const NOW = new Date('2026-12-24T12:00:00').getTime();
const system = (over: Partial<HomeSystem>): HomeSystem => ({ id: over.name!, kind: 'roof', name: '', createdAt: '', updatedAt: '', ...over });

it('orders by likely year, splits monthly from due now, and never prices what it cannot date', () => {
  const plan = replacementPlan(
    {
      ...emptyData(),
      systems: [
        system({ name: 'Alarm', kind: 'security', installYear: 2020, replaceCost: 500 }),
        system({ name: 'Roof', installYear: 2014, replaceCost: 12000 }), // 2036: 10 years, $100 a month
        system({ name: 'Water heater', kind: 'water-heater', installDate: '2016-05-01', replaceCost: 1500 }), // 2026: now
        system({ name: 'Windows', kind: 'windows' }),
        system({ name: 'Furnace', kind: 'heating', installYear: 2020 }), // 2038, no price
      ],
    },
    NOW,
  );
  expect(plan.rows.map((r) => [r.system.name, r.dueYear])).toEqual([['Water heater', 2026], ['Roof', 2036], ['Furnace', 2038], ['Alarm', undefined], ['Windows', undefined]]);
  expect(plan).toMatchObject({ monthly: 100, dueNow: 1500 });
});
