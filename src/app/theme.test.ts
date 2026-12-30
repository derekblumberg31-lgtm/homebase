import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOORS } from '../data/types';

const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

type Tokens = Record<string, string>;
const THEMES = ['light', 'dark'] as const;
const SKIES = ['dawn', 'day', 'dusk', 'night'] as const;

/** Every custom property the rules with these selectors set, in the order the stylesheet does. */
function tokensOf(selectors: string[]): Tokens {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, names]) => names.split(',').some((name) => selectors.includes(name.trim())));
  return Object.fromEntries(rules.flatMap(([, , body]) => [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])));
}

const pageTokens = (theme: string, door: string): Tokens => ({ ...tokensOf([':root']), ...tokensOf([`[data-door='${door}']`]), ...(theme === 'dark' ? tokensOf([":root[data-theme='dark']"]) : {}) });

function sceneTokens(theme: string, sky: string): Tokens {
  const dark = theme === 'dark' ? [":root[data-theme='dark'] .scene", `:root[data-theme='dark'] .scene[data-sky='${sky}']`] : [];
  return { ...pageTokens(theme, 'blue'), ...['.scene', `.scene[data-sky='${sky}']`, ...dark].reduce<Tokens>((all, selector) => ({ ...all, ...tokensOf([selector]) }), {}) };
}

function color(tokens: Tokens, name: string): string {
  const value = tokens[name];
  const inner = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (inner) return color(tokens, inner);
  expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
  return value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(tokens: Tokens, front: string, back: string): number {
  const [light, dark] = [front, back].map((name) => luminance(color(tokens, name))).sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const GROUNDS = ['--bg', '--surface', '--surface-2', '--fill'];

describe('every door is readable, by day and at night', () => {
  it.each(THEMES.flatMap((theme) => DOORS.map((door) => [theme, door])))('%s, %s door', (theme, door) => {
    const tokens = pageTokens(theme, door);
    expect(tokensOf([`[data-door='${door}']`]), 'the door has its own colors').toHaveProperty('--door-paint');
    expect(contrast(tokens, '--button-text', '--button-bg'), 'button text').toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens, '--door-text', '--door-paint'), 'chat bubble').toBeGreaterThanOrEqual(4.5);
    for (const ground of GROUNDS) expect(contrast(tokens, '--accent', ground), `links on ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens, '--toast-action', theme === 'dark' ? '--fill-strong' : '--text'), 'Undo in a toast').toBeGreaterThanOrEqual(4.5);
  });

  it.each(THEMES)('%s text', (theme) => {
    const tokens = pageTokens(theme, 'blue');
    for (const ground of [...GROUNDS, '--sidebar-bg']) for (const text of ['--text', '--text-2', '--text-3', '--red', '--green', '--amber']) expect(contrast(tokens, text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens, '--control-line', '--surface'), 'field outline').toBeGreaterThanOrEqual(3);
    for (const ring of ['--ring-late', '--ring-soon', '--ring-fine']) for (const ground of ['--bg', '--surface']) expect(contrast(tokens, ring, ground), `${ring} on ${ground}`).toBeGreaterThanOrEqual(3);
  });

  it.each(THEMES.flatMap((theme) => DOORS.map((door) => [theme, door])))('the see-through tab bar over anything: %s, %s door', (theme, door) => {
    const tokens = pageTokens(theme, door);
    const solid = Number(/\.tab-bar \{[^}]*color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\)/.exec(css)?.[1]) / 100;
    for (const behind of [0, 255]) {
      const mixed = [1, 3, 5].map((at) => Math.round(parseInt(color(tokens, '--bg').slice(at, at + 2), 16) * solid + behind * (1 - solid)).toString(16).padStart(2, '0'));
      const bar = { ...tokens, '--bar': `#${mixed.join('')}` };
      for (const label of ['--text-2', '--accent']) expect(contrast(bar, label, '--bar'), `${label} over ${behind ? 'white' : 'black'}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('the status line is readable on every sky', () => {
  it.each(THEMES.flatMap((theme) => SKIES.map((sky) => [theme, sky])))('%s, %s', (theme, sky) => {
    const tokens = sceneTokens(theme, sky);
    for (const text of ['--text', '--text-2', '--red']) for (const back of ['--sky', '--horizon']) expect(contrast(tokens, text, back), `${text} on ${back}`).toBeGreaterThanOrEqual(4.5);
  });
});

it('paints the same ground before the app loads', () => {
  for (const theme of THEMES) expect(html).toContain(color(pageTokens(theme, 'blue'), '--bg'));
});
