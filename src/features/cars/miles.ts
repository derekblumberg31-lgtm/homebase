import type { CarDetails, DateString, Task } from '../../data/types';
import { addDays, daysBetween, formatDate, formatEvery, formatInterval, parseDateInput, startOfDay, toDateInput } from '../../lib/dates';
import { AGO, type LastDoneChoice } from '../tasks/lastDone';
import type { CarRule } from './carJobs';
import { lastDoneKnown } from '../tasks/taskMath';

// Homebase works in dates, and cars in miles. This turns "every 5,000 miles or 6 months" into a date,
// from what the odometer has said so far. A new reading moves the dates.

/** Nothing is planned further ahead than this, in days. */
const TEN_YEARS = 3650;
/** Jobs that are already late, or may be, all start a month out: one visit to the shop, not one a week. */
const FIRST_VISIT = 30;

export const lastReading = ({ readings }: CarDetails) => readings[readings.length - 1];

/** Miles a year as the odometer tells it, over the last half year or so. Nothing until two readings are two months apart. */
export function measuredPace(car: CarDetails): number | undefined {
  const last = lastReading(car);
  const from = [...car.readings].reverse().find((r) => daysBetween(r.at, last.at) >= 180) ?? car.readings[0];
  const days = daysBetween(from.at, last.at);
  return days >= 60 ? Math.round(((last.miles - from.miles) / days) * 365) : undefined;
}

/** Miles a year: measured, or the owner's guess until it can be. */
export const milesPerYear = (car: CarDetails) => measuredPace(car) ?? car.milesPerYear;

/** What the odometer says on a day: a straight line between two readings, and the usual pace before and after them. */
export function milesOn(car: CarDetails, date: DateString): number {
  const { readings } = car;
  const perDay = milesPerYear(car) / 365;
  const next = readings.find((r) => r.at >= date);
  const before = [...readings].reverse().find((r) => r.at < date);
  if (!next) return Math.round(before!.miles + daysBetween(before!.at, date) * perDay);
  if (!before) return Math.max(0, Math.round(next.miles - daysBetween(date, next.at) * perDay));
  return Math.round(before.miles + ((next.miles - before.miles) * daysBetween(before.at, date)) / daysBetween(before.at, next.at));
}

/** Days from a date until the rule comes round. Miles only go up, so halving the gap finds the day. */
function daysFrom(car: CarDetails, { every, orDays }: CarRule, from: DateString): number {
  let [low, high] = [1, orDays ?? Math.max(0, daysBetween(from, lastReading(car).at)) + TEN_YEARS];
  if (!every) return high;
  const start = milesOn(car, from);
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (milesOn(car, toDateInput(addDays(parseDateInput(from), middle))) - start >= every) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** A rough "last done" as a date. "Not sure" counts from when the car was new, as if it had never been done. */
export function roughDate(car: CarDetails, choice: LastDoneChoice, now: number): DateString {
  if (choice !== 'not-sure') return toDateInput(addDays(startOfDay(now), -AGO[choice]));
  const { at, miles } = lastReading(car);
  const age = Math.ceil(miles / ((milesPerYear(car) || 1) / 365));
  return toDateInput(addDays(parseDateInput(at), -Math.min(age, 5 * TEN_YEARS)));
}

/** When a job is first due, when its last-done date is only a rough guess. */
export function firstCarDue(car: CarDetails, rule: CarRule, since: DateString, addedOn: Date): DateString {
  const due = addDays(parseDateInput(since), daysFrom(car, rule, since));
  const visit = addDays(addedOn, Math.min(FIRST_VISIT, roundDays(car, rule)));
  return toDateInput(due > visit ? due : visit);
}

/** Days between one time and the next, at today's pace. */
export const roundDays = (car: CarDetails, rule: CarRule) => daysFrom(car, rule, lastReading(car).at);

/** A car job with its dates worked out again, after a new reading, a finished job or a changed rule. */
export function pacedBy(car: CarDetails | undefined, task: Task): Task {
  const rule = task.byMiles;
  if (!car || !task.recurring || !rule) return task;
  if (lastDoneKnown(task)) return { ...task, intervalDays: daysFrom(car, rule, task.lastDoneAt) };
  // With no real last-done date, `lastDoneAt` is the day the rough answer was given.
  const dueDate = rule.since ? firstCarDue(car, rule, rule.since, parseDateInput(task.lastDoneAt)) : task.dueDate;
  return { ...task, intervalDays: roundDays(car, rule), dueDate };
}

/** Why a reading can't be right, or null. An odometer only goes up, and nobody drives 1,000 miles every day. */
export function readingProblem(readings: CarDetails['readings'], miles: number, on: DateString): string | null {
  if (!Number.isInteger(miles) || miles < 0 || miles > 1_000_000) return 'Type the number on the odometer, like 62,000.';
  const before = [...readings].reverse().find((r) => r.at < on);
  const after = readings.find((r) => r.at > on);
  if (before && miles < before.miles) return `It read ${milesText(before.miles)} on ${formatDate(before.at)}, so it can’t be lower after that.`;
  if (after && miles > after.miles) return `It read ${milesText(after.miles)} on ${formatDate(after.at)}, so it can’t be higher before that.`;
  if (before && miles - before.miles > 1000 * daysBetween(before.at, on)) return `That’s ${milesText(miles - before.miles)} since ${formatDate(before.at)}. Check the number.`;
  return null;
}

/** The car with one more reading. A second one on the same day replaces the first. */
export const withReading = (car: CarDetails, miles: number, at: DateString): CarDetails => ({
  ...car,
  readings: [...car.readings.filter((r) => r.at !== at), { at, miles }].sort((a, b) => a.at.localeCompare(b.at)),
});

/** "62,000", "62 000 mi" and "62000" are 62000. Anything else is NaN. */
export const parseMiles = (typed: string) => Number(typed.replace(/[,\s]|mi(les)?$/gi, '') || NaN);

export const milesText = (miles: number) => `${Math.round(miles).toLocaleString('en-US')} ${Math.round(miles) === 1 ? 'mile' : 'miles'}`;

/** What the odometer likely says that day, to the nearest hundred: it's an estimate. */
export const aboutMiles = (car: CarDetails, date: DateString) => `about ${milesText(Math.round(milesOn(car, date) / 100) * 100)}`;

/** "about 12,000 miles a year". Rounded, since it's only ever a rough pace. */
export const aboutPace = (car: CarDetails) => `about ${milesText(Math.max(500, Math.round(milesPerYear(car) / 500) * 500))} a year`;

/** "Every 5,000 miles or 6 months" for a car job, "Every 3 months" for the rest. */
export function repeatText({ byMiles, intervalDays }: Pick<Task, 'byMiles' | 'intervalDays'>): string {
  if (!byMiles) return formatEvery(intervalDays);
  return `Every ${milesText(byMiles.every)}${byMiles.orDays ? ` or ${formatInterval(byMiles.orDays)}` : ''}`;
}
