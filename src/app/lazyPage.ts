import { lazy, type ComponentType } from 'react';

const loaders: Array<() => Promise<unknown>> = [];
const RELOADED_KEY = 'homebase:reloaded-for-update';

/**
 * A new release replaces the old release's files, so a tab left open across it can ask for a screen that
 * is gone. Reloading picks up the new release. Only once in ten seconds, so a real fault can't loop.
 */
export function reloadForUpdate(error: unknown, now = Date.now()): Promise<never> {
  try {
    if (!navigator.onLine || now - Number(sessionStorage.getItem(RELOADED_KEY)) < 10_000) throw error;
    sessionStorage.setItem(RELOADED_KEY, String(now));
  } catch {
    return Promise.reject(error);
  }
  location.reload();
  return new Promise(() => {});
}

/** A screen kept out of the first download. */
export function lazyPage<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  loaders.push(load);
  return lazy(() => load().then((module) => ({ default: module[name] as M[K] & ComponentType<any> }), reloadForUpdate));
}

/** Fetches the other screens once the first has settled, so opening one doesn't wait. A failure here is silent: opening the screen tries again. */
export function preloadPages() {
  for (const load of loaders) load().catch(() => undefined);
}
