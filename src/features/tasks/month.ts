import type { ServiceEvent, Task } from '../../data/types';
import { addDays, parseDateInput, toDateInput } from '../../lib/dates';
import { dueDateOf } from './taskMath';

export interface CalendarDay {
  /** Open jobs whose next due date is this day. */
  due: Task[];
  /** Later runs of a repeating job, if each one is done on time. */
  repeats: Task[];
  done: ServiceEvent[];
}

/** Whole weeks (Sunday first) that cover the month. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1);
  const start = addDays(first, -first.getDay());
  const cells = Math.ceil((first.getDay() + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => toDateInput(addDays(start, i)));
}

/** What happens on each day from `from` to `to` (YYYY-MM-DD, inclusive). Days with nothing are left out. */
export function jobsByDay(tasks: Task[], events: ServiceEvent[], from: string, to: string, today: string): Map<string, CalendarDay> {
  const days = new Map<string, CalendarDay>();
  const on = (date: string) => {
    let day = days.get(date);
    if (!day) days.set(date, (day = { due: [], repeats: [], done: [] }));
    return day;
  };
  const inside = (date: string) => date >= from && date <= to;
  for (const task of tasks) {
    if (task.status !== 'open') continue;
    const due = toDateInput(dueDateOf(task));
    if (inside(due)) on(due).due.push(task);
    if (!task.recurring || !(task.intervalDays > 0)) continue;
    // An overdue job's next run counts from the day it gets done, so today at the earliest.
    const base = parseDateInput(due < today ? today : due);
    const skip = Math.max(1, Math.floor((parseDateInput(from).getTime() - base.getTime()) / 86_400_000 / task.intervalDays));
    for (let n = skip; ; n++) {
      const date = toDateInput(addDays(base, n * task.intervalDays));
      if (date > to) break;
      if (inside(date)) on(date).repeats.push(task);
    }
  }
  for (const event of events) if (inside(event.date)) on(event.date).done.push(event);
  return days;
}
