import type { HomeData } from '../data/store';
import { DAY_MS } from './dates';
import { plural } from './plural';

/** Pure rules for data safety: where the browser may clear data, when a backup is worth asking for, what counts as saved. */

export interface DeviceEnv {
  ua: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
}

/** Reads the real environment. Only the browser entry points call this. */
export function readDeviceEnv(): DeviceEnv {
  return {
    ua: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: isStandalone(),
  };
}

export function isStandalone(): boolean {
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const NOT_SAFARI = /Chrome|Chromium|CriOS|FxiOS|EdgiOS|Edg\/|OPR\/|Firefox|Android/;

/** iPhone, iPod, iPad, or an iPad that says it is a Mac. */
function isIPad(env: DeviceEnv): boolean {
  return /iPad/.test(env.ua) || (env.platform === 'MacIntel' && env.maxTouchPoints > 1);
}
export function isIOS(env: DeviceEnv): boolean {
  return /iPhone|iPod/.test(env.ua) || isIPad(env);
}
function isDesktopSafari(env: DeviceEnv): boolean {
  return !isIOS(env) && /Safari\//.test(env.ua) && !NOT_SAFARI.test(env.ua);
}

/** WebKit's seven-day rule applies: any iOS or iPadOS browser, and desktop Safari. */
export function hasSevenDayRule(env: DeviceEnv): boolean {
  return isIOS(env) || isDesktopSafari(env);
}

/** In a tab (not installed) where the browser may clear the data after a week unused. */
export function installMatters(env: DeviceEnv): boolean {
  return !env.standalone && hasSevenDayRule(env);
}

/** The installed app can open with its own empty storage on these (not yet checked on a real iPhone). */
export function mayOpenEmptyWhenInstalled(env: DeviceEnv): boolean {
  return env.standalone && hasSevenDayRule(env);
}

export type DeviceLabel = 'iPhone' | 'iPad' | 'Mac' | 'this device';

export function deviceLabel(env: DeviceEnv): DeviceLabel {
  if (isIPad(env)) return 'iPad';
  if (isIOS(env)) return 'iPhone';
  if (isDesktopSafari(env)) return 'Mac';
  return 'this device';
}

/** A blob download on iOS in the installed app often opens a preview with no save, so the date is not written. */
export function recordsOnDownload(env: DeviceEnv): boolean {
  return !(isIOS(env) && env.standalone);
}

// ---------- what is worth losing ----------

/** Rows the user made. */
export function entryCount(data: HomeData): number {
  return data.tasks.length + data.items.length + data.records.length + data.serviceEvents.length + data.systems.length;
}

export function hasFile(data: HomeData): boolean {
  return data.records.some((r) => r.fileIds.length > 0) || data.items.some((i) => i.photos.length > 0);
}

/** A single test entry is not worth a nudge; three entries or any file is. */
export function worthLosing(data: HomeData): boolean {
  return entryCount(data) >= 3 || hasFile(data);
}

export type BackupNudge = { kind: 'first' } | { kind: 'stale'; lastBackupAt: string };

export const BACKUP_STALE_DAYS = 14;

const COUNTED_KINDS = ['task-added', 'task-done', 'item-added', 'key-added', 'record-added', 'import'];
/** The activity log keeps this many entries, so a count that reaches it is "at least". */
const ACTIVITY_CAP = 200;

/** Jobs, items, keys and records added or done since a time. Capped by the activity log, and edits that log nothing aren't counted. */
export function changesSince(data: HomeData, iso: string): number {
  return data.activity.filter((a) => a.at > iso && COUNTED_KINDS.includes(a.kind)).length;
}

/** "1 thing added or done since", "200+ things added or done since". */
export function changesText(count: number): string {
  return count >= ACTIVITY_CAP ? `${ACTIVITY_CAP}+ things added or done since` : `${count} ${count === 1 ? 'thing' : 'things'} added or done since`;
}

/**
 * Whether to ask for a backup. Never because of a clock alone: a stale backup only counts when
 * something changed after it. A hidden row stays hidden until a backup is saved after hiding it.
 */
export function backupNudge(data: HomeData, now: number, dismissedAt?: string): BackupNudge | null {
  const last = data.settings.lastBackupAt;
  if (dismissedAt && (!last || dismissedAt > last)) return null;
  if (!last) return worthLosing(data) ? { kind: 'first' } : null;
  const old = now - new Date(last).getTime() >= BACKUP_STALE_DAYS * DAY_MS;
  const changed = data.activity.some((a) => a.at > last);
  return old && changed ? { kind: 'stale', lastBackupAt: last } : null;
}

/** At most one data-safety row shows: the install row first (in a tab), then the backup row. */
export function dataSafetyRow(state: { installMatters: boolean; installDismissed: boolean; nudge: BackupNudge | null }): 'install' | 'backup' | null {
  if (state.installMatters && !state.installDismissed) return 'install';
  return state.nudge ? 'backup' : null;
}

// ---------- storage ----------

export type StorageStatus = 'protected' | 'tab-at-risk' | 'best-effort' | 'unknown';

export function storageStatus(state: { persisted: boolean | 'unsupported'; installMatters: boolean }): StorageStatus {
  if (state.persisted === 'unsupported') return 'unknown';
  if (state.persisted) return 'protected';
  return state.installMatters ? 'tab-at-risk' : 'best-effort';
}

/** Where a Safari tab's data is safe from the 7-day rule: the Dock on a Mac, the Home Screen elsewhere. */
function installPlace(label: DeviceLabel): string {
  return label === 'Mac' ? 'Dock' : 'Home Screen';
}

export function storageCopy(status: StorageStatus, label: DeviceLabel): string {
  switch (status) {
    case 'protected':
      return 'Protected by this browser. It won’t be cleared to free up space.';
    case 'tab-at-risk':
      return `Safari can clear it after a week without a visit. Add Homebase to your ${installPlace(label)} so the 7-day rule doesn’t apply.`;
    case 'best-effort':
      return 'Kept on this device. The browser may clear it if space runs low.';
    case 'unknown':
      return 'Kept on this device. This browser doesn’t say whether it will keep it.';
  }
}

/** Every line the Storage row can show on this device, so its space can be held before the browser answers. */
export function storageCopyOptions(installMatters: boolean, label: DeviceLabel): string[] {
  const statuses: StorageStatus[] = installMatters ? ['protected', 'tab-at-risk', 'unknown'] : ['protected', 'best-effort', 'unknown'];
  return statuses.map((status) => storageCopy(status, label));
}

/** The words of the install row, for the device it is on. */
export function installRowCopy(label: DeviceLabel): { title: string; detail: string } {
  return { title: `Add to ${installPlace(label)}`, detail: 'Safari can clear data in a tab' };
}

/** "Last backed up 17 days ago · 2 things added or done since", or that there is no copy at all. */
export function backupRowCopy(data: HomeData, nudge: BackupNudge, now: number): { title: string; detail: string } {
  const title = 'Save a backup';
  if (nudge.kind === 'first') return { title, detail: 'Your data is only on this device' };
  const ago = `Last backed up ${plural(Math.floor((now - new Date(nudge.lastBackupAt).getTime()) / DAY_MS), 'day')} ago`;
  const changes = changesSince(data, nudge.lastBackupAt);
  return { title, detail: changes > 0 ? `${ago} · ${changesText(changes)}` : ago };
}

// ---------- saving a backup ----------

export type ShareOutcome = 'cancelled' | 'needs-tap' | 'fallback';

/** What a failed navigator.share() means: the user closed it, the tap ran out, or try a download. */
export function shareOutcome(error: unknown): ShareOutcome {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  if (name === 'AbortError') return 'cancelled';
  if (name === 'NotAllowedError') return 'needs-tap';
  return 'fallback';
}

/** The browser's means of getting a file out, passed in so the decision can be tested. */
export interface DeliverCaps {
  canShareFile: (file: File) => boolean;
  share: (file: File) => Promise<void>;
  download: (file: File) => void;
}

export type Delivery = 'shared' | 'downloaded' | 'downloaded-after-failed-share' | 'cancelled' | 'needs-tap';

/**
 * Hands a backup to the share sheet where it can, else downloads it. A cancelled share downloads
 * nothing. A download that follows a failed share runs after an await, with no tap left to
 * authorise it, so it is reported on its own.
 */
export async function deliverBackup(file: File, caps: DeliverCaps): Promise<Delivery> {
  let attemptedShare = false;
  if (caps.canShareFile(file)) {
    attemptedShare = true;
    try {
      await caps.share(file);
      return 'shared';
    } catch (error) {
      const outcome = shareOutcome(error);
      if (outcome === 'cancelled') return 'cancelled';
      if (outcome === 'needs-tap') return 'needs-tap';
    }
  }
  caps.download(file);
  return attemptedShare ? 'downloaded-after-failed-share' : 'downloaded';
}

/** Whether "Last backup" should be written for this delivery. A cancelled share never counts, and on iOS neither does a download that came after a failed share. */
export function recordsBackup(delivery: Delivery, env: DeviceEnv): boolean {
  if (delivery === 'shared') return true;
  if (delivery === 'downloaded') return recordsOnDownload(env);
  if (delivery === 'downloaded-after-failed-share') return !isIOS(env) && recordsOnDownload(env);
  return false;
}
