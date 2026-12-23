import { useSyncExternalStore } from 'react';
import type { HomeStore } from '../data/store';
import type { Task } from '../data/types';
import { uid } from '../data/ids';
import { addTask } from '../features/tasks/actions';
import { addDays, parseDateInput, toDateInput } from '../lib/dates';
import { clearFlag, readFlag, writeFlag } from '../lib/deviceFlags';
import { cloudConfig } from './config';
import { eventIdFor, homeEntry, planSync, type Entry, type GoogleEvent, type Memory } from './googlePlan';

/**
 * Two-way Google Calendar. Homebase makes one calendar of its own and can only see that one (the
 * calendar.app.created permission). The long-lived Google key stays in the `google-calendar` Edge
 * Function; this device gets an hour-long one and talks to Google itself.
 */

const CLIENT_ID = cloudConfig() ? import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID || '' : '';
/** The build offers it: it has a project and the owner's Google client id (docs/GOOGLE-CALENDAR.md). */
export const GOOGLE_CALENDAR = CLIENT_ID !== '';

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const FLAG = 'homebase:google-calendar';
const STATE_KEY = 'homebase:google-calendar-state';

export interface GoogleState {
  phase: 'unknown' | 'off' | 'on' | 'reconnect';
  busy: boolean;
  syncedAt?: string;
  failed?: boolean;
}

let state: GoogleState = { phase: 'unknown', busy: false };
const listeners = new Set<() => void>();
function set(patch: Partial<GoogleState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
export function useGoogleCalendar(): GoogleState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

interface Access {
  token: string;
  calendarId: string;
  until: number;
}
let access: Access | null = null;

/** Forgets the key held in memory, on sign-out. */
export function resetGoogle(): void {
  access = null;
  set({ phase: 'unknown', busy: false, syncedAt: undefined, failed: false });
}

async function ask(body: Record<string, string>): Promise<{ connected?: boolean; reconnect?: boolean; token?: string; calendarId?: string; expiresIn?: number }> {
  const { getClient } = await import('./client');
  const { data, error } = await (await getClient()).functions.invoke('google-calendar', { body });
  if (error) throw error;
  return data ?? {};
}

function take(reply: Awaited<ReturnType<typeof ask>>): Access | null {
  if (!reply.connected || !reply.token || !reply.calendarId) {
    access = null;
    set({ phase: reply.reconnect ? 'reconnect' : 'off' });
    return null;
  }
  access = { token: reply.token, calendarId: reply.calendarId, until: Date.now() + ((reply.expiresIn ?? 3600) - 120) * 1000 };
  set({ phase: 'on' });
  return access;
}

const returnAddress = () => new URL(`${import.meta.env.BASE_URL}settings/calendar`, location.origin).href;

/** Leaves for Google, which comes back to the calendar page with a one-time code. */
export function connectGoogle(): void {
  const token = `gcal.${uid()}`;
  sessionStorage.setItem(STATE_KEY, token);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: returnAddress(), response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state: token }).toString();
  location.assign(url.href);
}

/** Uses the code Google sent back, once. Null when this page load isn't a return from Google. */
export async function finishConnect(): Promise<'connected' | 'cancelled' | null> {
  const params = new URLSearchParams(location.search);
  const token = params.get('state');
  if (!token?.startsWith('gcal.')) return null;
  const expected = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  history.replaceState(history.state, '', location.pathname);
  const code = params.get('code');
  // A code this tab didn't ask for is never used: it could connect someone else's calendar.
  if (token !== expected || !code) return 'cancelled';
  return take(await ask({ action: 'connect', code, redirectUri: returnAddress() })) ? 'connected' : 'cancelled';
}

export async function disconnectGoogle(): Promise<void> {
  await ask({ action: 'disconnect' });
  access = null;
  clearFlag(FLAG);
  set({ phase: 'off', syncedAt: undefined, failed: false });
}

function readMemory(calendarId: string): Memory {
  try {
    const saved = JSON.parse(readFlag(FLAG) ?? 'null') as { calendarId?: string; memory?: Memory } | null;
    return saved?.calendarId === calendarId && saved.memory ? saved.memory : {};
  } catch {
    return {};
  }
}

class GoogleError extends Error {
  constructor(readonly status: number) {
    super(`Google Calendar replied ${status}`);
  }
}

/** One full comparison. Exported for the tests, which hand it a pretend Google. */
export async function runSync(store: HomeStore, { token, calendarId }: Pick<Access, 'token' | 'calendarId'>, send: typeof fetch = (...args) => fetch(...args)): Promise<void> {
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T | null> {
    const response = await send(base + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!response.ok) throw new GoogleError(response.status);
    return response.status === 204 ? null : ((await response.json()) as T);
  }

  const events: GoogleEvent[] = [];
  let page = '';
  do {
    const list = await call<{ items?: GoogleEvent[]; nextPageToken?: string }>(`?maxResults=2500&showDeleted=true${page && `&pageToken=${encodeURIComponent(page)}`}`);
    events.push(...(list?.items ?? []));
    page = list?.nextPageToken ?? '';
  } while (page);

  const { steps, memory } = planSync(store.getSnapshot().tasks, events, readMemory(calendarId));
  const save = () => writeFlag(FLAG, JSON.stringify({ calendarId, memory }));
  const settle = (id: string, entry: Entry) => {
    memory[id] = { home: entry, google: entry };
    save();
  };
  save();
  const now = () => new Date().toISOString();

  // Each step is remembered as it finishes, so a sync cut short carries on from there.
  for (const step of steps) {
    if (step.kind === 'push') {
      const id = eventIdFor(step.taskId);
      const day = { date: step.entry.date };
      const end = { date: toDateInput(addDays(parseDateInput(step.entry.date), 1)) };
      // The nulls turn an event someone gave a time back into an all-day one.
      const change = () => call(`/${id}`, 'PATCH', { summary: step.entry.title, status: 'confirmed', start: { ...day, dateTime: null }, end: { ...end, dateTime: null } });
      if (step.exists) await change();
      else {
        await call('', 'POST', {
          id,
          summary: step.entry.title,
          start: day,
          end,
          transparency: 'transparent',
          // All-day reminders count back from midnight, so this is 9 a.m. the day before.
          reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 900 }] },
          extendedProperties: { private: { homebase: '1' } },
        }).catch((error) => {
          if (error instanceof GoogleError && error.status === 409) return change();
          throw error;
        });
      }
      settle(step.taskId, step.entry);
    } else if (step.kind === 'remove') {
      await call(`/${eventIdFor(step.taskId)}`, 'DELETE').catch((error) => {
        if (!(error instanceof GoogleError && (error.status === 404 || error.status === 410))) throw error;
      });
      settle(step.taskId, null);
    } else if (step.kind === 'pull') {
      const current = store.getSnapshot().tasks.find((task) => task.id === step.task.id);
      // Edited here while this ran: the next sync compares again.
      if (current?.updatedAt !== step.task.updatedAt) continue;
      const moved = homeEntry(current)?.date !== step.entry.date;
      const next: Task = { ...current, name: step.entry.title || current.name, updatedAt: now() };
      if (moved && current.recurring) next.nextDue = step.entry.date;
      else if (moved) Object.assign(next, { dueDate: step.entry.date, nextDue: undefined });
      await store.put('tasks', next);
      memory[next.id] = { home: homeEntry(next), google: step.entry };
      save();
    } else {
      await addTask(store, { id: step.taskId, kind: 'project', name: step.entry.title, typeId: 'custom', location: '', lastDoneAt: toDateInput(), intervalDays: 30, dueDate: step.entry.date, recurring: false, status: 'open', priority: 'normal', category: 'other', createdAt: now(), updatedAt: now() });
      settle(step.taskId, step.entry);
      await call(`/${eventIdFor(step.taskId)}`, 'PATCH', { extendedProperties: { private: { homebase: '1' } } });
    }
  }
}

let running = false;
let again = false;

/** Syncs if this account is connected. Called after each account sync, so it works from an up-to-date home, and from the button. */
export async function syncGoogle(store: HomeStore): Promise<void> {
  if (!GOOGLE_CALENDAR || state.phase === 'off' || state.phase === 'reconnect') return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const held = () => (access && access.until > Date.now() ? access : null);
      if (!held()) {
        const reply = await ask({ action: 'token' });
        // Connecting may have finished while this was on its way; its key is the newer one.
        if (!held()) take(reply);
      }
      const ready = held();
      if (!ready) return;
      set({ busy: true, failed: false });
      await runSync(store, ready);
      set({ syncedAt: new Date().toISOString() });
    } while (again);
  } catch (error) {
    access = null;
    // 404 or 410 on the list: the Homebase calendar was deleted in Google. Connecting again makes a new one.
    if (error instanceof GoogleError && (error.status === 404 || error.status === 410)) set({ phase: 'reconnect' });
    else set({ failed: true });
  } finally {
    running = false;
    set({ busy: false });
  }
}
