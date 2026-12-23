import { beforeEach, describe, expect, it } from 'vitest';
import type { Task } from '../data/types';
import { completeTask, rescheduleTask } from '../features/tasks/actions';
import { homeEntry, eventIdFor, taskIdFor, type GoogleEvent } from './googlePlan';
import { runSync } from './googleCalendar';
import { freshStore } from '../test/freshStore';

const task = (over: Partial<Task> = {}): Task => ({ id: 'T-1', kind: 'maintenance', name: 'Gutters', typeId: 'custom', location: 'Roof', lastDoneAt: '2026-12-01', intervalDays: 30, recurring: true, status: 'open', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', ...over });

/** Enough of Google Calendar to sync with: ids stay taken after a delete, and deleted events are listed as cancelled. */
function pretendGoogle() {
  const events = new Map<string, GoogleEvent>();
  const writes: string[] = [];
  const touch = (event: GoogleEvent) => events.set(event.id, { ...event, updated: new Date().toISOString() });
  const send = (async (input: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const id = new URL(input).pathname.split('/events')[1].slice(1);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const json = (value: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(value), { status });
    if (method === 'GET') return json({ items: [...events.values()] });
    writes.push(method);
    if (method === 'POST') {
      if (events.has(body.id)) return json({}, 409);
      touch({ status: 'confirmed', ...body });
      return json({});
    }
    const old = events.get(id);
    if (!old) return json({}, 404);
    if (method === 'DELETE') {
      if (old.status === 'cancelled') return json({}, 410);
      touch({ ...old, status: 'cancelled' });
      return json({}, 204);
    }
    touch({ ...old, ...body });
    return json({});
  }) as unknown as typeof fetch;
  return { events, writes, touch, send };
}

const access = { token: 'test', calendarId: 'cal' };

beforeEach(() => {
  const saved = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
});

async function connected(over: Partial<Task> = {}) {
  const store = await freshStore();
  await store.put('tasks', task(over));
  const google = pretendGoogle();
  const sync = () => runSync(store, access, google.send);
  await sync();
  const event = () => google.events.get(eventIdFor('T-1'))!;
  const job = () => store.getSnapshot().tasks.find((t) => t.id === 'T-1')!;
  return { store, google, sync, event, job };
}

describe('two-way Google Calendar', () => {
  it('gives each job a valid event id that leads back to it', () => {
    for (const id of ['T-1', 'id_ab.9', crypto.randomUUID()]) {
      expect(eventIdFor(id)).toMatch(/^[0-9a-v]{5,1024}$/);
      expect(taskIdFor(eventIdFor(id))).toBe(id);
    }
    expect(eventIdFor(taskIdFor('abc123'))).toBe('abc123');
  });

  it('sends the name and date only, then has nothing more to do', async () => {
    const { google, sync, event } = await connected({ notes: 'Alarm code 1234' });
    expect(event()).toMatchObject({ summary: 'Gutters', start: { date: '2026-12-31' }, end: { date: '2027-01-01' } });
    expect(JSON.stringify(event())).not.toMatch(/Roof|1234/);
    await sync();
    expect(google.writes).toEqual(['POST']);
  });

  it('brings a move and a new name back from Google', async () => {
    const { google, sync, event, job } = await connected();
    google.touch({ ...event(), summary: 'Clean gutters', start: { dateTime: '2027-01-09T10:00:00-05:00' } });
    await sync();
    expect(homeEntry(job())).toEqual({ title: 'Clean gutters', date: '2027-01-09' });
    await sync();
    expect(google.writes).toEqual(['POST']);
  });

  it('sends a move made here to Google', async () => {
    const { store, sync, event, job } = await connected();
    await rescheduleTask(store, job(), '2027-02-02');
    await sync();
    expect(event().start).toMatchObject({ date: '2027-02-02' });
  });

  it('puts the date back after a job is done and that is undone', async () => {
    const { store, sync, event, job } = await connected();
    const { undo } = await completeTask(store, job(), { date: '2027-01-05' });
    await sync();
    expect(event().start).toMatchObject({ date: '2027-02-04' });
    await undo();
    await sync();
    expect(event().start).toMatchObject({ date: '2026-12-31' });
    expect(job().nextDue).toBeUndefined();
  });

  it('removes a finished one-off, and brings it back on undo', async () => {
    const { store, sync, event, job } = await connected({ recurring: false, dueDate: '2027-01-02' });
    const { undo } = await completeTask(store, job());
    await sync();
    expect(event().status).toBe('cancelled');
    await undo();
    await sync();
    expect(event().status).toBe('confirmed');
  });

  it('never deletes a job because its event was deleted', async () => {
    const { store, google, sync, event, job } = await connected();
    google.touch({ ...event(), status: 'cancelled' });
    await sync();
    await sync();
    expect(job().status).toBe('open');
    expect(event().status).toBe('cancelled');
    await rescheduleTask(store, job(), '2027-03-03');
    await sync();
    expect(event()).toMatchObject({ status: 'confirmed', start: { date: '2027-03-03' } });
  });

  it('turns an event added in Google into one job, and does not bring it back once deleted here', async () => {
    const { store, google, sync } = await connected();
    google.touch({ id: 'abc123', summary: 'Plumber', start: { date: '2027-01-20' } });
    google.touch({ id: 'abc124', summary: 'Every week', start: { date: '2027-01-20' }, recurrence: ['RRULE:FREQ=WEEKLY'] });
    await sync();
    await sync();
    const added = store.getSnapshot().tasks.filter((t) => t.id !== 'T-1');
    expect(added).toMatchObject([{ name: 'Plumber', dueDate: '2027-01-20', recurring: false }]);
    await store.remove('tasks', added[0].id);
    await sync();
    await sync();
    expect(store.getSnapshot().tasks).toHaveLength(1);
    expect(google.events.get('abc123')!.status).toBe('cancelled');
  });

  it('lets the later change win on a device that has not synced before', async () => {
    const { google, sync, event, job } = await connected();
    localStorage.removeItem('homebase:google-calendar');
    google.touch({ ...event(), start: { date: '2027-01-15' } });
    await sync();
    expect(homeEntry(job())!.date).toBe('2027-01-15');
  });
});
