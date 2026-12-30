import { expect, it } from 'vitest';
import { buildBackup, parseHomebaseBackup, readBackup } from '../../data/backup';
import { freshStore } from '../../test/freshStore';
import { belongingsFor } from '../report/belongings';
import { reportHistory } from '../report/report';
import { searchHome } from '../search/search';
import { completeTask } from '../tasks/actions';
import { dueDateOf } from '../tasks/taskMath';
import { toDateInput } from '../../lib/dates';
import { addUpkeep, removeCar, saveCar } from './actions';
import { carJob } from './carJobs';
import { withReading } from './miles';
import { carTask, type Car } from './upkeep';

const NOW = new Date('2026-12-29T12:00:00').getTime();
const crv: Car = {
  id: 'c1', kind: 'vehicle', name: '2018 Honda CR-V', serial: '1HGCM82633A004352', photos: [], createdAt: '', updatedAt: '',
  car: { fuel: 'gas', milesPerYear: 12_000, readings: [{ at: '2026-12-29', miles: 62_000 }] },
};

async function withCar() {
  const store = await freshStore();
  await store.put('items', crv);
  const { undo } = await addUpkeep(store, ['car-oil', 'car-brake-fluid'].map((key) => carTask(crv, carJob(key)!, 'few-months', NOW)));
  const job = (typeId: string) => store.getSnapshot().tasks.find((t) => t.typeId === typeId)!;
  const due = (typeId: string) => toDateInput(dueDateOf(job(typeId)));
  const car = () => store.getSnapshot().items.find((i) => i.id === 'c1');
  return { store, undo, job, due, car };
}

it('a new reading moves the jobs that go by miles, and Undo puts them back', async () => {
  const { store, due, car } = await withCar();
  expect([due('car-oil'), due('car-brake-fluid')]).toEqual(['2027-03-02', '2028-09-29']);
  const { moved, undo } = await saveCar(store, { ...crv, name: 'The CR-V', car: withReading(crv.car, 65_000, '2027-01-28') });
  expect(moved).toBe(1);
  expect([due('car-oil') < '2027-03-02', due('car-brake-fluid')]).toEqual([true, '2028-09-29']);
  expect(store.getSnapshot().tasks.map((t) => t.location)).toEqual(['The CR-V', 'The CR-V']);
  await undo();
  expect([due('car-oil'), car()?.name]).toEqual(['2027-03-02', '2018 Honda CR-V']);
});

it('done with the mileage: the reading is kept, and the next one counts from there', async () => {
  const { store, job, car } = await withCar();
  const { message, undo } = await completeTask(store, job('car-oil'), { date: '2027-03-01', miles: 67_000 });
  // 5,000 miles in the 62 days since the first reading is about 29,000 a year, so 5,000 more is two months.
  expect(car()?.car?.readings.at(-1)).toEqual({ at: '2027-03-01', miles: 67_000 });
  expect(job('car-oil')).toMatchObject({ lastDoneAt: '2027-03-01', dueDate: undefined, intervalDays: 62 });
  expect(message).toBe('Change the oil and filter done. Next May 2, 2027');
  await undo();
  expect(job('car-oil').byMiles?.since).toBe('2026-09-30');
  expect(car()?.car?.readings).toHaveLength(2);
});

it('Undo takes back the jobs just added, but not one that was finished meanwhile', async () => {
  const { store, undo, job } = await withCar();
  await completeTask(store, job('car-oil'), { date: '2027-01-02' });
  await undo();
  expect(store.getSnapshot().tasks.map((t) => t.typeId)).toEqual(['car-oil']);
});

it('removing a car takes its jobs with it, and Undo brings both back', async () => {
  const { store } = await withCar();
  const renamed = await saveCar(store, { ...crv, name: 'The CR-V' });
  const { undo } = await removeCar(store, crv);
  // Undo on the older "Saved" message, pressed after the car is gone.
  await renamed.undo();
  expect([store.getSnapshot().items, store.getSnapshot().tasks]).toEqual([[], []]);
  await undo();
  expect([store.getSnapshot().items.length, store.getSnapshot().tasks.length]).toEqual([1, 2]);
});

it('survives a backup, and a damaged car is refused before anything changes', async () => {
  const { store } = await withCar();
  const text = await buildBackup(store.getSnapshot(), []);
  expect(parseHomebaseBackup(readBackup(text)!).data.items).toEqual([crv]);
  const broken = (from: string, to: string) => parseHomebaseBackup(readBackup(text.replace(from, to))!);
  expect(text).toContain('"miles":62000');
  expect(() => broken('"miles":62000', '"miles":"lots"')).toThrow(/damaged/);
  expect(() => broken('"every":5000', '"every":0')).toThrow(/damaged/);
});

it('stays out of the home report and the insurance list, and search finds it by its VIN', async () => {
  const { store, job } = await withCar();
  await completeTask(store, job('car-oil'), { date: '2027-01-02' });
  const data = store.getSnapshot();
  expect(belongingsFor(data).count).toBe(0);
  expect(reportHistory(data)).toEqual([]);
  expect(searchHome(data, '1hgcm826').flatMap((g) => g.hits.map((h) => h.to))).toContain('/property/items/c1');
});
