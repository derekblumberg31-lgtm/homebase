import { useEffect, useState } from 'react';
import type { Door, ThemePreference } from '../data/types';

function systemTheme(): 'light' | 'dark' {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Colors the browser's own bar like the top of the page: on phones that is the sky while the house is on screen. */
export function paintChrome() {
  const sky = window.matchMedia('(max-width: 767px)').matches && document.querySelector('.scene');
  const color = getComputedStyle(sky || document.documentElement).getPropertyValue(sky ? '--sky' : '--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

/** Applies the theme and the front door's color to the page and browser chrome, following the system when asked to. */
export function useApplyTheme(preference: ThemePreference, door: Door = 'blue') {
  const [system, setSystem] = useState(systemTheme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystem(event.matches ? 'dark' : 'light');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const resolved = preference === 'system' ? system : preference;

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = resolved;
      root.dataset.door = door;
      root.style.colorScheme = resolved;
      paintChrome();
    };
    const changes = root.dataset.theme !== resolved || (root.dataset.door ?? door) !== door;
    // The old colors fade into the new ones, so a bright page never flashes on after a dark one. Without support it's a cut.
    if (changes && document.startViewTransition) document.startViewTransition(apply).ready.catch(() => {});
    else apply();
    try {
      // index.html reads these before the first paint.
      localStorage.setItem('homebase:theme', preference);
      localStorage.setItem('homebase:door', door);
    } catch {
      // The theme still applies for this visit.
    }
  }, [resolved, preference, door]);
}
