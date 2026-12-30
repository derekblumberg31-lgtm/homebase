import type { HomeData } from '../../data/store';
import type { TaskCategory, TipState } from '../../data/types';
import { addDays, DAY_MS, formatCurrency, formatDateShort, toDateInput } from '../../lib/dates';
import { backupNudge, changesSince, changesText } from '../../lib/dataSafety';
import { SYSTEM_LIFESPAN } from '../property/labels';
import { endingWithin } from '../records/coverage';
import { withInfo, type TaskItem } from '../tasks/taskMath';

/**
 * The rules behind Home: what needs attention now, what to do this season, and how complete the
 * home's record is. Plain rules today; the same shapes can be filled by smarter suggestions later
 * (home age, system install years and usage are already in the data).
 */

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

export type AttentionKind = 'warranty' | 'system' | 'backup' | 'install' | 'sync';

/** A fact about the home or this device that deserves a look, before it becomes a problem. */
export interface AttentionItem {
  /** 'record-<id>' | 'system-warranty-<id>' | 'system-<id>' | 'backup' | 'install' | 'sync-paused' */
  id: string;
  kind: AttentionKind;
  title: string;
  detail: string;
  /** The backup and install items point to '/settings'; on Home their rows are buttons instead. */
  href: string;
  /** Key kept in homebase:alert-rows-dismissed. Absent for the rows about this device, which have their own dismissal. */
  dismissKey?: string;
}

/** The most alert rows Home opens with. "Show N more" opens the rest in the same list. */
export const ALERT_ROW_CAP = 2;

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
  const items: AttentionItem[] = endingWithin(data, now).map((c) => {
    const id = c.record ? `record-${c.id}` : `system-warranty-${c.system!.id}`;
    return { id, kind: 'warranty', title: c.title, detail: endsText(c.ends, now), href: c.to, dismissKey: `${id}:${c.ends}` };
  });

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

/** Hides what was dismissed, then fills the alert slot. */
export function arrangeAttention(items: AttentionItem[], dismissed: ReadonlySet<string>, cap = ALERT_ROW_CAP): { rows: AttentionItem[]; more: AttentionItem[] } {
  const visible = items.filter((item) => !(item.dismissKey && dismissed.has(item.dismissKey)));
  // The backup, install and sync-paused rows are about this device, not the home, so they always take a slot.
  const pinned = visible.filter((item) => !item.dismissKey).sort((a, b) => Number(b.kind === 'sync') - Number(a.kind === 'sync'));
  const others = visible.filter((item) => !pinned.includes(item));
  const shown = Math.max(0, cap - pinned.length);
  return { rows: [...others.slice(0, shown), ...pinned], more: others.slice(shown) };
}

// ---------- The status sentence ----------

export interface HomeStatus {
  tone: 'overdue' | 'attention' | 'clear';
  /** One or two clauses; the first is the overdue one when tone is 'overdue'. */
  clauses: [string] | [string, string];
  text: string;
  /** Jobs that are overdue or due this week. */
  waiting: number;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function statusOf(tone: HomeStatus['tone'], waiting: number, clauses: HomeStatus['clauses']): HomeStatus {
  return { tone, clauses, text: clauses.join(', and '), waiting };
}

/** The one sentence under the title. It is only about jobs, because what needs a look has its own list below. With no jobs yet there is nothing to say. */
export function homeStatusFor(data: HomeData, now: number): HomeStatus | null {
  if (data.tasks.length === 0) return null;
  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now);
  const overdue = open.filter((i) => i.info.status === 'overdue').length;
  const dueSoon = open.filter((i) => i.info.status !== 'overdue' && i.info.daysLeft <= 7).length;

  if (overdue > 0) {
    const late = `${overdue} ${plural(overdue, 'job is', 'jobs are')} overdue`;
    return statusOf('overdue', overdue + dueSoon, dueSoon > 0 ? [late, `${dueSoon} ${plural(dueSoon, 'more is', 'more are')} due this week`] : [late]);
  }
  if (dueSoon > 0) return statusOf('attention', dueSoon, [`${dueSoon} ${plural(dueSoon, 'job is', 'jobs are')} due this week`]);
  return statusOf('clear', 0, [open.length ? 'No jobs are due this week' : 'Every job is done']);
}

export type Season = 'spring' | 'summer' | 'fall' | 'winter';

export const currentSeason = (now: number): Season => seasonOf(new Date(now).getMonth());

function seasonOf(month: number): Season {
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'fall';
  return 'winter';
}

export type Sky = 'dawn' | 'day' | 'dusk' | 'night';

/** Sunrise and sunset, in hours. shortcut: one middle-latitude clock for every home; use the home's own place if Homebase ever knows it. */
const SUN: Record<Season, [rise: number, set: number]> = { spring: [6.5, 19.5], summer: [5.5, 20.5], fall: [7, 18.5], winter: [7, 17] };

/** What the sky over the house on Home looks like at this time of day. */
export function skyAt(now: number): Sky {
  const date = new Date(now);
  const hour = date.getHours() + date.getMinutes() / 60;
  const [rise, set] = SUN[currentSeason(now)];
  if (hour < rise - 1 || hour >= set + 1) return 'night';
  if (hour < rise + 1) return 'dawn';
  return hour < set - 1 ? 'day' : 'dusk';
}

/** `savedAs` is a tip's earlier name, so what people already did about it still counts. */
const SEASONAL: Record<Season, (Omit<Recommendation, 'id'> & { savedAs?: string })[]> = {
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
    { title: 'Test the main water shutoff', why: 'Valves can seize when they sit, and minutes matter if a pipe bursts.', taskName: 'Test the main water shutoff', savedAs: 'Test the main water shut-off', category: 'water' },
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
    const id = `${tag}:${r.savedAs ?? r.taskName}`;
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

/** The suggestions still waiting for a decision (used by Homie and the launcher). */
export function recommendationsFor(data: HomeData, now: number): Recommendation[] {
  return seasonalTipsFor(data, now).tips.filter((t) => !t.status);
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
  for (const c of endingWithin(data, now, TIMELINE_DAYS)) {
    entries.push({
      id: c.record ? `record-${c.id}` : c.id,
      date: new Date(`${c.ends}T12:00:00`),
      title: `${c.title} ends`,
      detail: c.record?.kind === 'permit' ? 'Check whether it needs renewing' : 'Get anything covered fixed first',
      href: c.to,
      kind: 'warranty',
      overdue: false,
    });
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

