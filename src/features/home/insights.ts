import type { HomeData } from '../../data/store';
import type { HomeRecord, TaskCategory, TipState } from '../../data/types';
import { addDays, DAY_MS, formatCurrency, formatDateShort, toDateInput } from '../../lib/dates';
import { backupNudge, changesSince, changesText } from '../../lib/dataSafety';
import { SYSTEM_LIFESPAN } from '../property/labels';
import { EXPIRY_WARNING_DAYS } from '../records/labels';
import { taskCategory } from '../tasks/meta';
import { compareUrgency, countdownText, withInfo, type TaskItem } from '../tasks/taskMath';

/**
 * The rules behind Home: what needs attention now, what to do this season, and how complete the
 * home's record is. Plain rules today; the same shapes can be filled by smarter suggestions later
 * (home age, system install years and usage are already in the data).
 */

export interface Alert {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: 'overdue' | 'soon';
}

export interface Recommendation {
  id: string;
  title: string;
  why: string;
  /** Opens a prefilled task. */
  taskName: string;
  category: TaskCategory;
  intervalHint?: string;
  /** How often the job repeats; yearly when left out. */
  intervalDays?: number;
}

export interface SeasonalTip extends Recommendation {
  /** Undefined while it's still a suggestion. */
  status?: TipState;
}

/** Id prefix of a system's warranty row, so it is counted as a warranty and not as an aging system. */
const SYSTEM_WARRANTY_PREFIX = 'system-warranty-';

export type AttentionKind = 'warranty' | 'system' | 'backup' | 'sync';

/** A fact about the home or this device that deserves a look, before it becomes a problem. */
export interface AttentionItem {
  /** 'record-<id>' | 'system-warranty-<id>' | 'system-<id>' | 'backup' */
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  /** The backup item points to '/settings'; its Home row is a button when the page passes `onBackup`. */
  href: string;
  /** Key kept in homebase:alert-rows-dismissed. Absent for 'backup', which has its own dismissal. */
  dismissKey?: string;
}

/** The most alert rows Home shows. The rest are counted in "N more need a look". */
export const ALERT_ROW_CAP = 2;

/** Records whose end date falls from today through the warranty warning window, soonest first. */
export function endingSoon(records: HomeRecord[], now: number): HomeRecord[] {
  const today = toDateInput(new Date(now));
  const soon = toDateInput(addDays(new Date(now), EXPIRY_WARNING_DAYS));
  return records
    .filter((record) => record.expiresAt && record.expiresAt >= today && record.expiresAt <= soon)
    .sort((a, b) => (a.expiresAt ?? '').localeCompare(b.expiresAt ?? ''));
}

function endsText(expiresAt: string, now: number): string {
  const today = toDateInput(new Date(now));
  if (expiresAt === today) return 'Ends today';
  if (expiresAt === toDateInput(addDays(new Date(now), 1))) return 'Ends tomorrow';
  return `Ends ${formatDateShort(expiresAt, now)}`;
}

function staleDetail(data: HomeData, lastBackupAt: string, now: number): string {
  const days = Math.floor((now - new Date(lastBackupAt).getTime()) / DAY_MS);
  const ago = `Last backed up ${days} ${plural(days, 'day', 'days')} ago`;
  const changes = changesSince(data, lastBackupAt);
  return changes > 0 ? `${ago} · ${changesText(changes)}` : ago;
}

/** This device holds the only copy, so ask for a backup once there's something worth keeping. */
export function backupAttention(data: HomeData, now: number, backupDismissedAt?: string): AttentionItem | null {
  const nudge = backupNudge(data, now, backupDismissedAt);
  if (!nudge) return null;
  return {
    id: 'backup',
    kind: 'backup',
    title: 'Save a backup',
    detail: nudge.kind === 'stale' ? staleDetail(data, nudge.lastBackupAt, now) : 'Your data is only on this device',
    href: '/settings',
  };
}

/** Everything that needs a look, uncapped: warranties ending (records and systems, soonest first), systems past their life, then backup. */
export function attentionFor(data: HomeData, now: number, backupDismissedAt?: string): AttentionItem[] {
  const warranties: { endsAt: string; item: AttentionItem }[] = endingSoon(data.records, now).map((record) => ({
    endsAt: record.expiresAt!,
    item: {
      id: `record-${record.id}`,
      kind: 'warranty' as const,
      title: record.title,
      detail: endsText(record.expiresAt!, now),
      href: `/records/${record.id}`,
      dismissKey: `record-${record.id}:${record.expiresAt}`,
    },
  }));
  const today = toDateInput(new Date(now));
  const soon = toDateInput(addDays(new Date(now), EXPIRY_WARNING_DAYS));
  for (const system of data.systems) {
    if (!system.warrantyExpires || system.warrantyExpires < today || system.warrantyExpires > soon) continue;
    warranties.push({
      endsAt: system.warrantyExpires,
      item: {
        id: `${SYSTEM_WARRANTY_PREFIX}${system.id}`,
        kind: 'warranty',
        title: `${system.name} warranty`,
        detail: endsText(system.warrantyExpires, now),
        href: `/property/systems/${system.id}`,
        dismissKey: `${SYSTEM_WARRANTY_PREFIX}${system.id}:${system.warrantyExpires}`,
      },
    });
  }
  // Stable sort: records stay ahead of systems when two end on the same day.
  warranties.sort((a, b) => a.endsAt.localeCompare(b.endsAt));
  const items: AttentionItem[] = warranties.map((w) => w.item);

  const year = new Date(now).getFullYear();
  const systems: { item: AttentionItem; over: number }[] = [];
  for (const system of data.systems) {
    const life = SYSTEM_LIFESPAN[system.kind];
    if (!life || !system.installYear) continue;
    const age = year - system.installYear;
    if (age < life) continue;
    systems.push({
      over: age - life,
      item: {
        id: `system-${system.id}`,
        kind: 'system',
        title: system.name,
        detail: systemAgeDetail(age, life),
        href: `/property/systems/${system.id}`,
        dismissKey: `system-${system.id}:${system.installYear}`,
      },
    });
  }
  systems.sort((a, b) => b.over - a.over || a.item.title.localeCompare(b.item.title));
  items.push(...systems.map((s) => s.item));

  const backup = backupAttention(data, now, backupDismissedAt);
  if (backup) items.push(backup);
  return items;
}

/** Home names the place, not the time of day: the property's name, or "Home" when it has none. */
export function homeTitle(nickname?: string): string {
  return nickname?.trim() || 'Home';
}

/** "18 years old, at its usual life of 18" at equality; "past its usual" only when it is older. */
export function systemAgeDetail(age: number, life: number): string {
  return age > life ? `${age} years old, past its usual ${life}` : `${age} years old, at its usual life of ${life}`;
}

/** Hides what was dismissed, then fills the alert slot. A backup or sync-paused row always takes a slot. `counted` is what the status sentence covers (never the backup). */
export function arrangeAttention(
  items: AttentionItem[],
  dismissed: ReadonlySet<string>,
): { rows: AttentionItem[]; more: AttentionItem[]; counted: AttentionItem[] } {
  const visible = items.filter((item) => !(item.dismissKey && dismissed.has(item.dismissKey)));
  // The backup and sync-paused rows are about this device, not the home, so they always take a slot and are never counted.
  const pinned = visible.filter((item) => item.kind === 'backup' || item.kind === 'sync').sort((a, b) => Number(b.kind === 'sync') - Number(a.kind === 'sync'));
  const counted = visible.filter((item) => !pinned.includes(item));
  const rows = [...counted.slice(0, Math.max(0, ALERT_ROW_CAP - pinned.length)), ...pinned];
  return { rows, more: counted.filter((item) => !rows.includes(item)), counted };
}

export function alertsFor(data: HomeData, now: number): Alert[] {
  const alerts: Alert[] = [];
  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now).sort(compareUrgency);
  for (const { task, info } of open.filter((i) => i.info.status === 'overdue')) {
    alerts.push({ id: `task-${task.id}`, title: task.name, detail: countdownText(info), href: `/tasks/${task.id}`, tone: 'overdue' });
  }
  for (const item of attentionFor(data, now)) {
    alerts.push({ id: item.id, title: item.title, detail: item.detail, href: item.href, tone: 'soon' });
  }
  return alerts;
}

// ---------- The status sentence ----------

export interface HomeStatus {
  tone: 'empty' | 'overdue' | 'attention' | 'clear';
  /** One or two clauses; the first is the overdue one when tone is 'overdue'. */
  clauses: [string] | [string, string];
  text: string;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The sub-line of Home's "Coming up" row. */
export function comingUpSub(comingUp: number, ending: number): string {
  if (!comingUp) return 'Nothing in the next three months';
  return `${comingUp} in the next three months${ending ? ` · ${ending} ${plural(ending, 'warranty', 'warranties')} ending` : ''}`;
}
const NAME_LIMIT = 40;

function statusOf(tone: HomeStatus['tone'], clauses: HomeStatus['clauses']): HomeStatus {
  return { tone, clauses, text: clauses.join(', and ') };
}

function alertClause(data: HomeData, counted: AttentionItem[], afterOverdue: boolean): string {
  const n = counted.length;
  const systems = counted.filter((item) => item.kind === 'system').length;
  const records = counted.filter((item) => item.kind === 'warranty');
  const allWarranties = records.every((item) => item.id.startsWith(SYSTEM_WARRANTY_PREFIX) || data.records.find((r) => `record-${r.id}` === item.id)?.kind === 'warranty');
  if (systems === 0) {
    return allWarranties ? (n === 1 ? '1 warranty ends soon' : `${n} warranties end soon`) : n === 1 ? '1 end date is coming up' : `${n} end dates are coming up`;
  }
  if (records.length === 0) return n === 1 ? '1 system is past its usual life' : `${n} systems are past their usual life`;
  return `${n} ${afterOverdue ? 'other ' : ''}things need a look`;
}

/** The one sentence under the greeting. Says only what Homebase was told; the backup is never in it. */
export function homeStatusFor(data: HomeData, now: number, counted: AttentionItem[]): HomeStatus {
  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now).sort(compareUrgency);
  const overdue = open.filter((i) => i.info.status === 'overdue').length;
  const dueSoon = open.filter((i) => i.info.status !== 'overdue' && i.info.daysLeft <= 7).length;

  if (overdue > 0) {
    const a = `${overdue} ${plural(overdue, 'job is', 'jobs are')} overdue`;
    if (counted.length > 0) return statusOf('overdue', [a, alertClause(data, counted, true)]);
    if (dueSoon > 0) return statusOf('overdue', [a, `${dueSoon} ${plural(dueSoon, 'more is', 'more are')} due this week`]);
    return statusOf('overdue', [a]);
  }

  const w = `${dueSoon} ${plural(dueSoon, 'job is', 'jobs are')} due this week`;
  if (data.tasks.length === 0) {
    if (counted.length === 0) return statusOf('empty', ['Add the jobs your home needs']);
    const b = alertClause(data, counted, false);
    return statusOf('attention', [b.charAt(0).toUpperCase() + b.slice(1)]);
  }
  if (dueSoon > 0) {
    return statusOf('attention', counted.length > 0 ? [w, alertClause(data, counted, false)] : [w]);
  }
  if (counted.length > 0) return statusOf('attention', ['Nothing is overdue', alertClause(data, counted, false)]);

  const first = open[0];
  if (!first) return statusOf('clear', ['All clear. Nothing else is planned']);
  const name = first.task.name.length > NAME_LIMIT ? `${first.task.name.slice(0, NAME_LIMIT)}…` : first.task.name;
  return statusOf('clear', [`All clear. Next up on ${formatDateShort(first.info.dueDate, now)}: ${name}`]);
}

type Season = 'spring' | 'summer' | 'fall' | 'winter';

export const currentSeason = (now: number): Season => seasonOf(new Date(now).getMonth());

function seasonOf(month: number): Season {
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'fall';
  return 'winter';
}

const SEASONAL: Record<Season, Omit<Recommendation, 'id'>[]> = {
  spring: [
    { title: 'Service the air conditioning', why: 'Before the first hot week, when technicians get busy.', taskName: 'Service the air conditioning', category: 'air' },
    { title: 'Clean the gutters', why: 'Spring rain finds every clog.', taskName: 'Clean the gutters', category: 'outdoor' },
    { title: 'Test smoke and CO alarms', why: 'A good habit at each time change.', taskName: 'Test smoke and CO alarms', category: 'safety', intervalDays: 180 },
  ],
  summer: [
    { title: 'Check outdoor faucets and hoses', why: 'Small leaks waste a lot of water in summer.', taskName: 'Check outdoor faucets and hoses', category: 'water' },
    { title: 'Clean the dryer vent', why: 'Lint build-up is a common cause of house fires.', taskName: 'Clean out the dryer vent', category: 'appliance' },
    { title: 'Inspect the deck or patio', why: 'Loose boards and peeling sealant are easier to fix in dry weather.', taskName: 'Inspect the deck or patio', category: 'outdoor' },
  ],
  fall: [
    { title: 'Service the furnace', why: 'Before the first cold night.', taskName: 'Service the furnace', category: 'air' },
    { title: 'Drain and store garden hoses', why: 'Prevents frozen and burst outdoor pipes.', taskName: 'Drain and store garden hoses', category: 'outdoor' },
    { title: 'Seal drafts around doors and windows', why: 'Cuts heating bills all winter.', taskName: 'Seal drafts around doors and windows', category: 'maintenance' },
  ],
  winter: [
    { title: 'Test the main water shut-off', why: 'Valves can seize when they sit, and minutes matter if a pipe bursts.', taskName: 'Test the main water shut-off', category: 'water' },
    { title: 'Test the sump pump', why: 'Snowmelt is when it’s needed most.', taskName: 'Test the sump pump', category: 'water' },
    { title: 'Swap the HVAC filter', why: 'The heating runs hardest now.', taskName: 'Swap the HVAC filter', category: 'air', intervalDays: 90 },
  ],
};

export const similar = (a: string, b: string) => {
  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3));
  const wa = words(a);
  let shared = 0;
  for (const w of words(b)) if (wa.has(w)) shared += 1;
  return shared >= 2;
};

export const SNOOZE_DAYS = 14;

/**
 * This season's suggestions with what the homeowner did about each: planned, done or snoozed ones
 * stay visible with their status; hidden ones and anything already in Tasks are left out.
 */
export function seasonalTipsFor(data: HomeData, now: number): { tips: SeasonalTip[]; snoozed: number } {
  const date = new Date(now);
  const season = seasonOf(date.getMonth());
  const tag = `${season}-${date.getFullYear()}`;
  const today = toDateInput(date);
  const states = data.settings.tipStates ?? {};
  let snoozed = 0;
  const tips: SeasonalTip[] = [];
  for (const r of SEASONAL[season]) {
    const id = `${tag}:${r.taskName}`;
    const status = states[id];
    if (data.settings.dismissedTips.includes(id) || status?.state === 'hidden') continue;
    if (status?.state === 'snoozed' && status.until && status.until > today) {
      snoozed += 1;
      continue;
    }
    const active = !status || status.state === 'snoozed';
    if (active && data.tasks.some((t) => t.status === 'open' && similar(t.name, r.taskName))) continue;
    tips.push({ ...r, id, status: active ? undefined : status });
  }
  return { tips, snoozed };
}

/** The suggestions still waiting for a decision (used by the Assistant and the launcher). */
export function recommendationsFor(data: HomeData, now: number): Recommendation[] {
  return seasonalTipsFor(data, now).tips.filter((t) => !t.status);
}

// ---------- Home snapshot ----------

export interface SnapshotFact {
  id: 'age' | 'rooms' | 'hvac' | 'next';
  label: string;
  value: string;
  detail: string;
  href: string;
  tone?: 'good' | 'warn' | 'overdue' | 'muted';
}

const HVAC_KINDS = new Set(['heating', 'cooling']);

export function snapshotFor(data: HomeData, now: number): SnapshotFact[] {
  const year = new Date(now).getFullYear();
  const built = data.property?.yearBuilt;
  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now).sort(compareUrgency);
  const next = open[0];

  const hvac = data.systems.filter((s) => HVAC_KINDS.has(s.kind));
  const airOverdue = open.some((i) => i.info.status === 'overdue' && taskCategory(i.task) === 'air');
  let hvacFact: SnapshotFact;
  if (airOverdue) {
    hvacFact = { id: 'hvac', label: 'Heating and cooling', value: 'Service overdue', detail: 'An air or filter task is late', href: '/tasks', tone: 'overdue' };
  } else if (hvac.length === 0) {
    hvacFact = { id: 'hvac', label: 'Heating and cooling', value: 'Not added', detail: 'Add your furnace or AC', href: '/property/systems', tone: 'muted' };
  } else {
    const aged = hvac.filter((s) => s.installYear).map((s) => ({ s, age: year - s.installYear!, life: SYSTEM_LIFESPAN[s.kind] ?? 15 }));
    const worst = aged.sort((a, b) => b.age / b.life - a.age / a.life)[0];
    hvacFact = worst
      ? worst.age >= worst.life
        ? { id: 'hvac', label: 'Heating and cooling', value: 'Past its lifespan', detail: `${worst.s.name}, ${worst.age} years`, href: '/property/systems', tone: 'warn' }
        : { id: 'hvac', label: 'Heating and cooling', value: worst.age >= worst.life * 0.8 ? 'Plan a replacement' : 'In good shape', detail: `${worst.s.name}, ${worst.age} ${worst.age === 1 ? 'year' : 'years'} old`, href: '/property/systems', tone: worst.age >= worst.life * 0.8 ? 'warn' : 'good' }
      : { id: 'hvac', label: 'Heating and cooling', value: `${hvac.length} ${hvac.length === 1 ? 'system' : 'systems'}`, detail: 'Add install years for age alerts', href: '/property/systems' };
  }

  return [
    built
      ? { id: 'age', label: 'Home age', value: `${Math.max(0, year - built)} ${Math.max(0, year - built) === 1 ? 'year' : 'years'}`, detail: `Built in ${built}`, href: '/property/details' }
      : { id: 'age', label: 'Home age', value: 'Unknown', detail: 'Add the year built', href: '/property/details', tone: 'muted' },
    { id: 'rooms', label: 'Rooms', value: String(data.rooms.length), detail: data.rooms.length ? data.rooms.slice(0, 2).map((r) => r.name).join(', ') + (data.rooms.length > 2 ? '…' : '') : 'None added yet', href: '/property', tone: data.rooms.length ? undefined : 'muted' },
    hvacFact,
    next
      ? { id: 'next', label: 'Next maintenance', value: next.info.status === 'overdue' || next.info.daysLeft <= 1 ? countdownText(next.info) : formatDateShort(next.info.dueDate, now), detail: next.task.name, href: `/tasks/${next.task.id}`, tone: next.info.status === 'overdue' ? 'overdue' : undefined }
      : { id: 'next', label: 'Next maintenance', value: 'Nothing planned', detail: 'Add your first task', href: '/tasks?new=1', tone: 'muted' },
  ];
}

// ---------- Maintenance timeline ----------

export interface TimelineEntry {
  id: string;
  date: Date;
  title: string;
  detail: string;
  href: string;
  kind: 'task' | 'warranty';
  overdue: boolean;
  item?: TaskItem;
}

export interface TimelineMonth {
  key: string;
  label: string;
  entries: TimelineEntry[];
}

export const TIMELINE_DAYS = 90;

/** Open tasks and ending warranties over the next three months, grouped by month; overdue first. */
export function timelineFor(data: HomeData, now: number): TimelineMonth[] {
  const horizon = addDays(new Date(now), TIMELINE_DAYS).getTime();
  const entries: TimelineEntry[] = withInfo(data.tasks.filter((t) => t.status === 'open'), now)
    .filter((i) => i.info.dueDate.getTime() <= horizon)
    .map((i) => ({
      id: `task-${i.task.id}`,
      date: i.info.dueDate,
      title: i.task.name,
      detail: [i.task.location, i.task.cost ? formatCurrency(i.task.cost) : null].filter(Boolean).join(' · '),
      href: `/tasks/${i.task.id}`,
      kind: 'task' as const,
      overdue: i.info.status === 'overdue',
      item: i,
    }));
  const today = toDateInput(new Date(now));
  for (const r of data.records) {
    if (!r.expiresAt || r.expiresAt < today) continue;
    const date = new Date(`${r.expiresAt}T12:00:00`);
    if (date.getTime() > horizon) continue;
    entries.push({ id: `record-${r.id}`, date, title: `${r.title} ends`, detail: 'Check what’s still covered', href: `/records/${r.id}`, kind: 'warranty', overdue: false });
  }
  for (const s of data.systems) {
    if (!s.warrantyExpires || s.warrantyExpires < today) continue;
    const date = new Date(`${s.warrantyExpires}T12:00:00`);
    if (date.getTime() > horizon) continue;
    entries.push({ id: `system-${s.id}`, date, title: `${s.name} warranty ends`, detail: 'Book any covered repairs first', href: `/property/systems/${s.id}`, kind: 'warranty', overdue: false });
  }
  entries.sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.date.getTime() - b.date.getTime());

  const months: TimelineMonth[] = [];
  for (const entry of entries) {
    const key = entry.overdue ? 'overdue' : `${entry.date.getFullYear()}-${entry.date.getMonth()}`;
    const label = entry.overdue ? 'Overdue' : entry.date.toLocaleDateString('en-US', { month: 'long', year: entry.date.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
    let month = months.find((m) => m.key === key);
    if (!month) months.push((month = { key, label, entries: [] }));
    month.entries.push(entry);
  }
  return months;
}

