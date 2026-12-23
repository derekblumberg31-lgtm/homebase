import type { Task } from '../data/types';
import { isRealDate, toDateInput } from '../lib/dates';
import { dueDateOf } from '../features/tasks/taskMath';

/** What one job looks like in either place. Null: not there (done, deleted, or removed from the calendar). */
export type Entry = { title: string; date: string } | null;
/** What this device last saw on each side, by task id. It is how a change is told from old news. */
export type Memory = Record<string, { home: Entry; google: Entry }>;

export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  updated?: string;
  start?: { date?: string; dateTime?: string };
  recurrence?: string[];
  recurringEventId?: string;
  extendedProperties?: { private?: Record<string, string> };
}

export type Step =
  | { kind: 'push'; taskId: string; entry: NonNullable<Entry>; exists: boolean }
  | { kind: 'remove'; taskId: string }
  | { kind: 'pull'; task: Task; entry: NonNullable<Entry> }
  | { kind: 'import'; taskId: string; entry: NonNullable<Entry> };

const FROM_GOOGLE = 'gcal-';

/** Google allows 0-9 and a-v in an event id, so ours is the task id in hex. Every device works out the same one. */
export function eventIdFor(taskId: string): string {
  if (taskId.startsWith(FROM_GOOGLE)) return taskId.slice(FROM_GOOGLE.length);
  return `hb${[...new TextEncoder().encode(taskId)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function taskIdFor(eventId: string): string {
  const hex = /^hb((?:[0-9a-f]{2})+)$/.exec(eventId)?.[1];
  if (!hex) return FROM_GOOGLE + eventId;
  return new TextDecoder().decode(Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16)));
}

const same = (a: Entry, b: Entry) => a?.title === b?.title && a?.date === b?.date;

export function homeEntry(task: Task | undefined): Entry {
  return task?.status === 'open' ? { title: task.name, date: toDateInput(dueDateOf(task)) } : null;
}

function googleEntry(event: GoogleEvent | undefined): Entry {
  const date = event?.start?.date ?? event?.start?.dateTime?.slice(0, 10);
  if (!event || event.status === 'cancelled' || !isRealDate(date)) return null;
  return { title: (event.summary ?? '').trim().slice(0, 200), date };
}

/**
 * Compares the two sides with what was last seen and says what to do. `memory` is the part already settled.
 * Removing an event in Google never deletes the job: the job stays in Homebase and out of the calendar until it next changes.
 */
export function planSync(tasks: Task[], events: GoogleEvent[], seen: Memory): { steps: Step[]; memory: Memory } {
  const byTask = new Map(tasks.map((task) => [task.id, task]));
  const byEvent = new Map(events.filter((event) => !event.recurringEventId).map((event) => [taskIdFor(event.id), event]));
  const steps: Step[] = [];
  const memory: Memory = {};
  for (const id of new Set([...byTask.keys(), ...byEvent.keys()])) {
    const task = byTask.get(id);
    const event = byEvent.get(id);
    const home = homeEntry(task);
    const google = googleEntry(event);
    const last = seen[id];
    if (!home && !google) {
      // Kept, so undoing "done" reads as a change made here, not as an event someone deleted in Google.
      if (last) memory[id] = { home, google };
      continue;
    }
    if (!home) {
      const ours = task || last || event?.extendedProperties?.private?.homebase || !id.startsWith(FROM_GOOGLE);
      if (ours) steps.push({ kind: 'remove', taskId: id });
      // Repeating events made in Google are left alone: Homebase counts repeats from when a job is done.
      else if (!event?.recurrence && google!.title) steps.push({ kind: 'import', taskId: id, entry: google! });
      continue;
    }
    const homeChanged = !last || !same(home, last.home);
    const googleChanged = last ? !same(google, last.google) : Boolean(event);
    if (same(home, google) || (!homeChanged && !googleChanged)) {
      memory[id] = { home, google };
      continue;
    }
    // Both changed since last time, or this device has not seen it before: the later change wins.
    const takeGoogle = googleChanged && (!homeChanged || (event?.updated ?? '') > task!.updatedAt);
    if (!takeGoogle) steps.push({ kind: 'push', taskId: id, entry: home, exists: Boolean(event) });
    else if (google) steps.push({ kind: 'pull', task: task!, entry: google });
    else memory[id] = { home, google };
  }
  return { steps, memory };
}
