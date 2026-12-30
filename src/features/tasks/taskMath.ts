import type { Task } from '../../data/types';
import { addDays, DAY_MS, parseDateInput, startOfDay } from '../../lib/dates';

export type TaskStatus = 'healthy' | 'due' | 'overdue' | 'done';

export interface TaskInfo {
  dueDate: Date;
  /** Whole days until due; negative once overdue. */
  daysLeft: number;
  status: TaskStatus;
  /** For recurring tasks: how far through the interval we are, 0–100+. */
  percentUsed: number;
}

export interface TaskItem {
  task: Task;
  info: TaskInfo;
}

const DUE_SOON_DAYS = 7;
const DUE_SOON_PERCENT = 85;

/**
 * A recurring task with a `dueDate` means "last done is not recorded; first due on `dueDate`".
 * Its `lastDoneAt` is only the day it was added and is never shown as a last-done date.
 */
export function lastDoneKnown(task: Pick<Task, 'recurring' | 'dueDate'>): boolean {
  return !(task.recurring && task.dueDate);
}

/**
 * When a task is due, in order: a snoozed or rescheduled date (`nextDue`), then `dueDate`
 * (a one-off's due date, or a recurring task's first due date when last done is unknown),
 * then the last done date plus the interval.
 */
export function dueDateOf(task: Pick<Task, 'recurring' | 'lastDoneAt' | 'intervalDays' | 'dueDate' | 'nextDue'>): Date {
  if (task.nextDue) return parseDateInput(task.nextDue);
  if (task.dueDate) return parseDateInput(task.dueDate);
  return addDays(parseDateInput(task.lastDoneAt), task.intervalDays);
}

export function getTaskInfo(task: Task, nowMs: number): TaskInfo {
  const dueDate = dueDateOf(task);
  const today = startOfDay(nowMs);
  const daysLeft = Math.round((dueDate.getTime() - today.getTime()) / DAY_MS);
  const elapsed = nowMs - parseDateInput(task.lastDoneAt).getTime();
  const percentUsed = task.recurring && lastDoneKnown(task) ? Math.max(0, (elapsed / (task.intervalDays * DAY_MS)) * 100) : 0;

  let status: TaskStatus;
  if (task.status === 'done') status = 'done';
  else if (daysLeft < 0) status = 'overdue';
  else if (daysLeft <= DUE_SOON_DAYS || (task.recurring && percentUsed >= DUE_SOON_PERCENT)) status = 'due';
  else status = 'healthy';

  return { dueDate, daysLeft, status, percentUsed };
}

const RANK: Record<TaskStatus, number> = { overdue: 0, due: 1, healthy: 2, done: 3 };

export function compareUrgency(a: TaskItem, b: TaskItem): number {
  if (RANK[a.info.status] !== RANK[b.info.status]) return RANK[a.info.status] - RANK[b.info.status];
  return a.info.daysLeft - b.info.daysLeft;
}

export interface CountdownParts {
  /** The number to set large, or null for "Today" / "Tomorrow" / "Done". */
  value: number | null;
  unit: string;
  overdue: boolean;
  /** Full phrase for screen readers and plain-text spots. */
  label: string;
}

/** Days while the exact number helps someone plan, then months, then years. */
function largestUnit(days: number): { value: number; unit: string } {
  if (days >= 730) return { value: Math.floor(days / 365), unit: 'years' };
  if (days >= 60) return { value: Math.floor(days / 30), unit: 'months' };
  return { value: days, unit: days === 1 ? 'day' : 'days' };
}

/** The countdown in words: "11 months", "41 days", "Tomorrow", "Today", "2 days over". */
export function countdownParts(info: TaskInfo): CountdownParts {
  if (info.status === 'done') return { value: null, unit: 'Done', overdue: false, label: 'Done' };
  if (info.status === 'overdue') {
    const { value, unit } = largestUnit(Math.max(1, -info.daysLeft));
    return { value, unit: `${unit} over`, overdue: true, label: `${value} ${unit} overdue` };
  }
  if (info.daysLeft <= 0) return { value: null, unit: 'Today', overdue: false, label: 'Due today' };
  if (info.daysLeft === 1) return { value: null, unit: 'Tomorrow', overdue: false, label: 'Due tomorrow' };
  const { value, unit } = largestUnit(info.daysLeft);
  return { value, unit, overdue: false, label: `${value} ${unit} left` };
}

/** The most segments a ring has. More than this and a phone can't show them apart. */
const MAX_SEGMENTS = 14;

/**
 * The countdown as a ring: one segment for each day of the wait, or for each week, month, quarter or year of a longer
 * one. `left` is how many are lit, and one stays lit to the last day. A ring never shows less than a week, so a job due
 * tomorrow looks nearly empty even if it was added today. Late or done, there is nothing left to count: the ring is a
 * single unbroken piece.
 */
export function ringOf(task: Pick<Task, 'lastDoneAt'>, info: TaskInfo): { total: number; left: number } {
  if (info.status === 'overdue' || info.status === 'done') return { total: 1, left: 1 };
  const wait = Math.max(7, Math.round((info.dueDate.getTime() - parseDateInput(task.lastDoneAt).getTime()) / DAY_MS));
  const unit = [1, 7, 30, 91, 365].find((days) => Math.round(wait / days) <= MAX_SEGMENTS) ?? wait / MAX_SEGMENTS;
  const total = Math.round(wait / unit);
  return { total, left: Math.min(total, Math.max(1, Math.round((info.daysLeft / wait) * total))) };
}

export function countdownText(info: TaskInfo): string {
  const { value, unit } = countdownParts(info);
  return value === null ? unit : `${value} ${unit}`;
}

/** Estimated yearly spend on a task. One-off tasks count once. */
export function annualCost(task: Pick<Task, 'cost' | 'intervalDays' | 'recurring'>): number {
  if (!task.cost) return 0;
  return task.recurring ? (task.cost * 365) / task.intervalDays : 0;
}

export function withInfo(tasks: Task[], now: number): TaskItem[] {
  return tasks.map((task) => ({ task, info: getTaskInfo(task, now) }));
}
