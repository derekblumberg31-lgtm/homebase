// Per-device flags in localStorage, and the only module that touches these keys. Every call is
// safe when storage is missing or throws: reads return null, writes do nothing. The keys keep the
// app's old name, because devices already have them.
//
// One exception, by design: when cloud sync is configured, the Supabase library keeps its own sign-in
// session in localStorage under `sb-<project-ref>-auth-token` (and a short-lived `...-code-verifier`
// during Google sign-in). The library manages those keys. src/cloud/client.ts only checks they exist.

export type DeviceFlagKey =
  | 'homebase:starter-dismissed'
  | 'homebase:move-row-dismissed'
  | 'homebase:install-row-dismissed'
  | 'homebase:backup-row-dismissed'
  | 'homebase:alert-rows-dismissed'
  | 'homebase:ai-answers'
  | 'homebase:google-calendar'
  | 'homebase:task-sort'
  | 'homebase:device-id'
  | 'homebase:terms-accepted'
  | 'homebase:sync-state';

export function readFlag(key: DeviceFlagKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Returns true when the value was stored. */
export function writeFlag(key: DeviceFlagKey, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function clearFlag(key: DeviceFlagKey): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

const HOME_FLAGS: DeviceFlagKey[] = [
  'homebase:starter-dismissed',
  'homebase:backup-row-dismissed',
  // Nothing writes this one now. Devices that used an earlier version still have it.
  'homebase:alert-rows-dismissed',
];

/**
 * After "Erase everything": what was hidden described a home that no longer exists, so a fresh
 * start shows it again. The install row is about this browser, not the home, so it stays hidden.
 */
export function clearHomeFlags(): void {
  for (const key of HOME_FLAGS) clearFlag(key);
}
