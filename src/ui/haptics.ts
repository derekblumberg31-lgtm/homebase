/**
 * A short tick on the moments that commit something: a job marked done, a swipe action taken. Nothing else
 * gets one. It uses the Vibration API where the browser has it (Android Chrome); iPhone Safari does not, so
 * there it does nothing. It stays silent when the reader has asked for reduced motion.
 */
export const TICK_MS = 8;

export function tick(env: { vibrate?: (pattern: number) => boolean; reducedMotion: boolean } = defaultEnv()): boolean {
  if (env.reducedMotion || typeof env.vibrate !== 'function') return false;
  try {
    return env.vibrate(TICK_MS);
  } catch {
    return false;
  }
}

function defaultEnv() {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  return {
    vibrate: nav && typeof nav.vibrate === 'function' ? nav.vibrate.bind(nav) : undefined,
    reducedMotion: typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}
