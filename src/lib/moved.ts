import { mayOpenEmptyWhenInstalled, type DeviceEnv } from './dataSafety';

/** Only the build at the app's old address has this: the new address, "/domora/". Everywhere else it's empty. */
export const MOVED_TO: string = import.meta.env.VITE_MOVED_TO ?? '';

/**
 * The same page at the new address, or null to stay. A browser keeps one storage for both, so nothing is lost on the way.
 * An app on an Apple Home Screen or Dock has its own, so it stays put and Settings shows how to move (MoveSheet).
 */
export function movedHref(page: Pick<Location, 'pathname' | 'search' | 'hash'>, env: DeviceEnv, to = MOVED_TO, base = import.meta.env.BASE_URL): string | null {
  if (!to || mayOpenEmptyWhenInstalled(env)) return null;
  return to + page.pathname.slice(base.length) + page.search + page.hash;
}
