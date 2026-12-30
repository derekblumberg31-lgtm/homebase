import { describe, expect, it } from 'vitest';
import type { CarDetails, Item, Task } from '../../data/types';
import { milesOn, milesPerYear, pacedBy, parseMiles, readingProblem, repeatText, withReading } from './miles';
import { inferTask } from '../tasks/infer';
import { CAR_JOBS, carJob, typicalDays } from './carJobs';
import { carNamed, carTask, saysCar, upkeepFor } from './upkeep';

const NOW = new Date('2026-12-29T12:00:00').getTime();
const car = (readings: [string, number][], guess = 12_000, more: Partial<CarDetails> = {}): CarDetails => ({ fuel: 'gas', milesPerYear: guess, readings: readings.map(([at, miles]) => ({ at, miles })), ...more });
const item = (details: CarDetails) => ({ id: 'c1', kind: 'vehicle', name: 'CR-V', photos: [], createdAt: '', updatedAt: '', car: details }) satisfies Item;
const oil = (more: Partial<Task> = {}): Task => ({
  id: 't', kind: 'maintenance', name: 'Change the oil', typeId: 'custom', location: '', lastDoneAt: '2026-01-01', intervalDays: 1, recurring: true, status: 'open', createdAt: '2026-12-29T17:00:00.000Z', updatedAt: '',
  byMiles: { every: 5000, orDays: 180 }, ...more,
});

describe('how much a car is driven', () => {
  it('is the owner’s guess until two readings are two months apart, then what the odometer says', () => {
    expect(milesPerYear(car([['2026-01-01', 60_000]]))).toBe(12_000);
    expect(milesPerYear(car([['2026-01-01', 60_000], ['2026-02-01', 63_000]]))).toBe(12_000);
    expect(milesPerYear(car([['2026-01-01', 60_000], ['2027-01-01', 70_000]]))).toBe(10_000);
  });
  it('goes by the last half year, not what it was years ago', () => {
    expect(milesPerYear(car([['2020-01-01', 0], ['2026-01-01', 90_000], ['2026-07-02', 92_991]]))).toBeCloseTo(6000, -2);
  });
});

it('reads the odometer between readings, before them and after them', () => {
  const c = car([['2026-01-01', 60_000], ['2026-01-11', 61_000]]);
  expect(milesOn(c, '2026-01-06')).toBe(60_500);
  expect(milesOn(c, '2026-01-11')).toBe(61_000);
  expect(milesOn(c, '2027-01-11')).toBe(73_000);
  expect(milesOn(c, '2025-01-01')).toBe(48_000);
  expect(milesOn(car([['2026-01-01', 500]]), '2020-01-01')).toBe(0);
});

describe('miles become days', () => {
  it('whichever comes first: the miles for someone who drives a lot, the months for someone who doesn’t', () => {
    expect(pacedBy(car([['2026-01-01', 60_000]], 18_250), oil()).intervalDays).toBe(100);
    expect(pacedBy(car([['2026-01-01', 60_000]], 3000), oil()).intervalDays).toBe(180);
  });
  it('a new reading moves the date', () => {
    // 4,000 miles in the 40 days since the oil change: 1,000 to go.
    expect(pacedBy(car([['2026-01-01', 60_000], ['2026-02-10', 64_000]], 18_250), oil()).intervalDays).toBe(60);
    // Past it already: due on the day it got there, so the job shows as overdue.
    expect(pacedBy(car([['2026-01-01', 60_000], ['2026-02-20', 70_000]]), oil()).intervalDays).toBe(25);
  });
  it('a car that isn’t driven waits for the months, or ten years', () => {
    const parked = car([['2026-01-01', 60_000], ['2026-07-01', 60_000]]);
    expect(pacedBy(parked, oil()).intervalDays).toBe(180);
    expect(pacedBy(parked, oil({ lastDoneAt: '2026-07-01', byMiles: { every: 5000 } })).intervalDays).toBe(3650);
  });
  it('leaves other jobs, and jobs with no car, as they are', () => {
    expect(pacedBy(car([['2026-01-01', 60_000]]), oil({ byMiles: undefined, intervalDays: 90 })).intervalDays).toBe(90);
    expect(pacedBy(undefined, oil()).intervalDays).toBe(1);
  });
});

describe('a job added with a rough last-done date', () => {
  const due = (id: string, choice: Parameters<typeof carTask>[2], details: CarDetails) => carTask(item(details), carJob(id)!, choice, NOW);
  const driven = car([['2026-12-29', 62_000]]);

  it('is due by miles or months from then', () => {
    // 5,000 miles at 12,000 a year is 153 days, 90 of them gone.
    expect(due('car-oil', 'few-months', driven)).toMatchObject({ dueDate: '2027-03-02', intervalDays: 153, byMiles: { every: 5000, orDays: 180, since: '2026-09-30' } });
    // Goes by age only, so it has no miles.
    expect(due('car-brake-fluid', 'over-a-year', driven)).toMatchObject({ dueDate: '2027-12-29', intervalDays: 730 });
    expect(due('car-brake-fluid', 'over-a-year', driven).byMiles).toBeUndefined();
  });
  it('not sure means never: a month from now if the car is past it, or when it gets there', () => {
    expect(due('car-brake-fluid', 'not-sure', driven).dueDate).toBe('2027-01-28');
    expect(due('car-transmission', 'not-sure', driven).dueDate).toBe('2027-01-28');
    // 80,000 is 18,000 miles away.
    expect(due('car-plugs', 'not-sure', driven).dueDate).toMatch(/^2028-0[67]/);
    // A car with few miles isn't told its spark plugs are due.
    expect(due('car-plugs', 'not-sure', car([['2026-12-29', 3000]])).dueDate! > '2032').toBe(true);
  });
  it('moves with a new reading until it’s done, then counts from the real date', () => {
    const task = due('car-oil', 'few-months', driven);
    const faster = car([['2026-12-29', 62_000], ['2027-01-28', 64_500]]);
    const moved = pacedBy(faster, task);
    expect(moved.dueDate! < task.dueDate!).toBe(true);
    const done = pacedBy(driven, { ...task, lastDoneAt: '2027-01-10', dueDate: undefined });
    expect(done).toMatchObject({ dueDate: undefined, intervalDays: 153 });
  });
  it('keeps a first date it can’t work out again', () => {
    expect(pacedBy(driven, oil({ dueDate: '2027-05-01' }))).toMatchObject({ dueDate: '2027-05-01', intervalDays: 153 });
  });
});

describe('what a car is offered', () => {
  const ids = (details: CarDetails, tasks: Task[] = []) => upkeepFor(item(details), tasks).map((j) => j.key);
  const at: [string, number][] = [['2026-12-29', 20_000]];

  it('fits how it runs: no oil for an electric car, and extra jobs for a hybrid or all-wheel drive', () => {
    const electric = ids(car(at, 12_000, { fuel: 'electric' }));
    expect(electric).toEqual(['car-tires', 'car-brake-fluid', 'car-cabin', 'car-battery', 'car-recalls', 'car-rotate', 'car-wipers']);
    expect(ids(car(at, 12_000, { fuel: 'hybrid' }))).toContain('car-hybrid-filter');
    expect(ids(car(at))).not.toContain('car-differential');
    expect(ids(car(at, 12_000, { awd: true }))).toContain('car-differential');
  });
  it('leaves out what is already on this car’s list, however it was typed', () => {
    const mine = { itemId: 'c1' };
    expect(ids(car(at), [oil({ ...mine, name: 'Oil change at Jiffy' })])).not.toContain('car-oil');
    expect(ids(car(at), [oil({ ...mine, typeId: 'car-tires', name: 'Tires' })])).not.toContain('car-tires');
    expect(ids(car(at), [oil({ itemId: 'another', name: 'Oil change' })])).toContain('car-oil');
    expect(ids(car(at), [oil({ ...mine, name: 'Oil change', status: 'done' })])).toContain('car-oil');
  });
  it('knows each job by its own name', () => {
    for (const job of CAR_JOBS) expect(CAR_JOBS.filter((j) => j.said.test(job.name.toLowerCase())).map((j) => j.key), job.name).toEqual([job.key]);
  });
});

it('refuses an odometer that goes backward or jumps too far', () => {
  const readings = [{ at: '2026-12-01', miles: 62_000 }, { at: '2026-12-20', miles: 62_800 }];
  expect(readingProblem(readings, 62_900, '2026-12-29')).toBeNull();
  // The same day again is a correction.
  expect(readingProblem(readings, 62_500, '2026-12-20')).toBeNull();
  expect(readingProblem(readings, 62_400, '2026-12-10')).toBeNull();
  expect(readingProblem(readings, 6290, '2026-12-29')).toMatch(/read 62,800 miles on Dec 20, 2026, so it can’t be lower/);
  expect(readingProblem(readings, 62_900, '2026-12-10')).toMatch(/can’t be higher before/);
  expect(readingProblem(readings, 629_000, '2026-12-29')).toMatch(/Check the number/);
  expect(readingProblem([], NaN, '2026-12-29')).toMatch(/Type the number/);
  expect([parseMiles('62,000'), parseMiles('62 000 mi'), parseMiles('0'), parseMiles(''), parseMiles('lots')]).toEqual([62_000, 62_000, 0, NaN, NaN]);
});

it('keeps readings in order, one a day', () => {
  const c = withReading(withReading(withReading(car([['2026-12-01', 62_000]]), 63_000, '2026-12-29'), 62_400, '2026-12-10'), 62_900, '2026-12-29');
  expect(c.readings).toEqual([{ at: '2026-12-01', miles: 62_000 }, { at: '2026-12-10', miles: 62_400 }, { at: '2026-12-29', miles: 62_900 }]);
});

it('says the rule the way a manual does', () => {
  expect(repeatText({ intervalDays: 100, byMiles: { every: 5000, orDays: 180 } })).toBe('Every 5,000 miles or 6 months');
  expect(repeatText({ intervalDays: 100, byMiles: { every: 60_000 } })).toBe('Every 60,000 miles');
  expect(repeatText({ intervalDays: 90 })).toBe('Every 3 months');
});

describe('a car job typed by hand', () => {
  it('is about a car when it says so, but a car seat or carport isn’t', () => {
    for (const text of ['Wash the car', 'vacuum the truck', 'Detail both cars']) expect(saysCar(text), text).toBe(true);
    for (const text of ['Clean the car seat', 'Sweep the carport', 'Shampoo the carpet', 'Fix the tap']) expect(saysCar(text), text).toBe(false);
  });

  it('is filled in as the same job, and the furnace’s filter and oil stay the furnace’s', () => {
    expect(inferTask('Change the oil')).toMatchObject({ typeId: 'car-oil', category: 'vehicle', byMiles: { every: 5000, orDays: 180 } });
    expect(inferTask('car air filter')).toMatchObject({ typeId: 'engine-air' });
    expect(inferTask('Replace the air filter')).toMatchObject({ typeId: 'hvac-1' });
    expect(inferTask('Replace the furnace oil filter')?.category).not.toBe('vehicle');
    expect(inferTask('Change the oil in the mower')?.typeId).not.toBe('car-oil');
    expect(inferTask('Fix the flat tire')).toMatchObject({ kind: 'repair', category: 'vehicle' });
    expect(inferTask('Car leaking oil')).toMatchObject({ kind: 'repair', category: 'vehicle' });
    expect(inferTask('Water leaking under the sink')).toMatchObject({ kind: 'repair', category: 'water' });
  });
  it('has a plain interval for when no car is saved', () => {
    expect([5000, 15_000, 45_000].map((every) => typicalDays({ every }))).toEqual([150, 450, 1095]);
    expect(typicalDays({ every: 5000, orDays: 180 })).toBe(180);
  });
  it('is matched to the car it names, in full or in short', () => {
    const crv = { ...item(car([['2026-01-01', 1]])), id: 'a', name: '2018 Honda CR-V' };
    const mazda = { ...item(car([['2026-01-01', 1]])), id: 'b', name: '2020 Mazda 3' };
    const named = (text: string, cars = [crv, mazda]) => carNamed(text, cars)?.id;
    expect(named('Change the oil in the CR-V')).toBe('a');
    expect(named('Wash the Mazda 3')).toBe('b');
    expect(named('Rotate the tires every 3 months')).toBeUndefined();
    expect(named('Wash the CR-V', [crv, { ...crv, id: 'c', name: '2022 Honda CR-V' }])).toBeUndefined();
  });
});
