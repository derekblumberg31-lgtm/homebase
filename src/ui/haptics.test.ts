import { describe, expect, it, vi } from 'vitest';
import { TICK_MS, tick } from './haptics';

describe('haptic tick', () => {
  it('vibrates briefly where the browser supports it', () => {
    const vibrate = vi.fn(() => true);
    expect(tick({ vibrate, reducedMotion: false })).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(TICK_MS);
    expect(TICK_MS).toBeLessThanOrEqual(15);
  });
  it('does nothing without the Vibration API (iPhone)', () => {
    expect(tick({ vibrate: undefined, reducedMotion: false })).toBe(false);
  });
  it('is off under reduced motion', () => {
    const vibrate = vi.fn(() => true);
    expect(tick({ vibrate, reducedMotion: true })).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });
  it('never throws', () => {
    expect(tick({ vibrate: () => { throw new Error('blocked'); }, reducedMotion: false })).toBe(false);
  });
});
