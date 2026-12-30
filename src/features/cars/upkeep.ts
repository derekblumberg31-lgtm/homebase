import { uid } from '../../data/ids';
import type { Item, Task } from '../../data/types';
import { startOfDay, toDateInput } from '../../lib/dates';
import type { LastDoneChoice } from '../tasks/lastDone';
import { CAR_JOBS, noteFor, type CarJob } from './carJobs';
import { firstCarDue, pacedBy, roughDate } from './miles';

/** An item that is a car. */
export type Car = Item & { car: NonNullable<Item['car']> };
export const isCar = (item: Item | undefined): item is Car => Boolean(item?.car);

/** "CR-V" as people type it: CRV, cr v. A name with no letters or digits matches nothing. */
const typedAs = (name: string) => {
  const parts = name.split(/[^a-z0-9]+/i).filter(Boolean);
  return parts.length ? `\\b${parts.join('[^a-z0-9]*')}\\b` : '(?!)';
};
const says = (text: string, name: string) => new RegExp(typedAs(name), 'i').test(text);

/** "2020 Ford F-150 Lariat" is a make, then words for the model. */
const wordsIn = (name: string) => name.replace(/^\d{4}\s+/, '').split(/\s+/).filter(Boolean);

/** Whether words name this car: "Honda CR-V", "my crv", "the F150". A plain word like Pilot has to have its capital, past the first word: it could be the pilot light. */
export function namesCar(text: string, { name }: Pick<Car, 'name'>): boolean {
  const [make = '', ...rest] = wordsIn(name);
  const model = rest.length ? rest : [make];
  return (
    (rest.length > 0 && says(text, `${make} ${rest[0]}`)) ||
    model.some((word) => /[a-z]/i.test(word) && /\d|\w-\w/.test(word) && says(text, word)) ||
    (/^[A-Z]/.test(model[0]) && new RegExp(`\\S\\s+${typedAs(model[0])}`).test(text))
  );
}

/** "Wash the car" is about a car, whichever one it is. A car seat isn't. */
export const saysCar = (text: string) => /\b(?:cars?|trucks?|suvs?|minivans?|vans?|vehicles?)\b(?! ?(?:ports?|seats?)\b)/i.test(text);

/** The one car some words name. Nothing when two would fit. */
export function carNamed(text: string, cars: Car[]): Car | undefined {
  const inFull = cars.filter(({ name }) => says(text, name));
  const named = inFull.length ? inFull : cars.filter((car) => namesCar(text, car));
  return named.length === 1 ? named[0] : undefined;
}

/** The car a question is about: the one it names, the only one of that make ("my Honda"), or the only one there is. */
export function carMeant(text: string, items: Item[]): Car | undefined {
  const cars = items.filter(isCar);
  const ofMake = cars.filter(({ name }) => new RegExp(`\\b(my|our|the) ${typedAs(wordsIn(name)[0] ?? '')}`, 'i').test(text));
  return carNamed(text, cars) ?? (ofMake.length === 1 ? ofMake[0] : cars.length === 1 ? cars[0] : undefined);
}

/** The question without the car's name, to see what's being asked about it, or with a word in the name's place. */
export function withoutName(text: string, { name }: Pick<Car, 'name'>, instead = ' '): string {
  let word = instead;
  return wordsIn(name).reduce((rest, part) => {
    const next = rest.replace(new RegExp(typedAs(part), 'gi'), word);
    if (next !== rest) word = ' ';
    return next;
  }, text);
}

/** What this car could still have on its list: the jobs that fit it and aren't there yet. */
export function upkeepFor({ id, car }: Item, tasks: Task[]): CarJob[] {
  if (!car) return [];
  const listed = tasks.filter((t) => t.itemId === id && t.status === 'open');
  return CAR_JOBS.filter((job) => (!job.fuels || job.fuels.includes(car.fuel)) && (!job.awd || car.awd) && !listed.some((t) => t.typeId === job.key || job.said.test(t.name.toLowerCase())));
}

/** The task for a job that was picked, first due by the rough answer to "When did you last do this?" */
export function carTask(item: Car, job: CarJob, choice: LastDoneChoice, now: number): Task {
  const stamp = new Date(now).toISOString();
  const { every, orDays } = job;
  const task: Task = {
    id: uid(),
    kind: 'maintenance',
    name: job.name,
    typeId: job.key,
    // Shown under the job's name everywhere, so two cars' oil changes can be told apart.
    location: item.name,
    itemId: item.id,
    lastDoneAt: toDateInput(new Date(now)),
    intervalDays: 0,
    dueDate: firstCarDue(item.car, job, roughDate(item.car, choice, now), startOfDay(now)),
    recurring: true,
    status: 'open',
    category: 'vehicle',
    notes: noteFor(job),
    createdAt: stamp,
    updatedAt: stamp,
  };
  return every ? pacedBy(item.car, { ...task, byMiles: { every, orDays, since: roughDate(item.car, choice, now) } }) : { ...task, intervalDays: orDays! };
}
