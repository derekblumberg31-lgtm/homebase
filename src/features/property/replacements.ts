import type { HomeData } from '../../data/store';
import type { HomeSystem } from '../../data/types';
import { SYSTEM_LIFESPAN } from './labels';

export interface Replacement {
  system: HomeSystem;
  /** Install year plus the usual life. Missing when either isn't known. */
  dueYear?: number;
  /** Zero or less: already at or past its usual life. */
  yearsLeft?: number;
}

export interface ReplacementPlan {
  rows: Replacement[];
  /** Dollars a month that cover every priced system by its year. */
  monthly: number;
  /** The cost of priced systems already past their usual life. */
  dueNow: number;
}

export function replacementPlan(data: HomeData, now: number): ReplacementPlan {
  const year = new Date(now).getFullYear();
  const rows = data.systems
    .map((system): Replacement => {
      const installed = system.installYear ?? (system.installDate ? Number(system.installDate.slice(0, 4)) : undefined);
      const life = SYSTEM_LIFESPAN[system.kind];
      return installed && life ? { system, dueYear: installed + life, yearsLeft: installed + life - year } : { system };
    })
    .sort((a, b) => (a.dueYear ?? 9999) - (b.dueYear ?? 9999) || a.system.name.localeCompare(b.system.name));
  let monthly = 0;
  let dueNow = 0;
  for (const { system, yearsLeft } of rows) {
    if (!system.replaceCost || yearsLeft === undefined) continue;
    if (yearsLeft > 0) monthly += system.replaceCost / (yearsLeft * 12);
    else dueNow += system.replaceCost;
  }
  return { rows, monthly: Math.ceil(monthly), dueNow };
}
