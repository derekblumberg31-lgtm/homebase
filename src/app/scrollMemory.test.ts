import { describe, expect, it } from 'vitest';
import { recallScroll, rememberScroll, tabIndexAt, tabTapAction } from './scrollMemory';

describe('scroll memory', () => {
  it('returns to where a list was, and to the top for a screen never seen', () => {
    rememberScroll('a', 412.6);
    expect(recallScroll('a')).toBe(413);
    expect(recallScroll('never')).toBe(0);
    rememberScroll('a', -5);
    expect(recallScroll('a')).toBe(0);
  });
  it('forgets the oldest entries past its limit', () => {
    for (let i = 0; i < 120; i++) rememberScroll(`k${i}`, i);
    expect(recallScroll('k0')).toBe(0);
    expect(recallScroll('k119')).toBe(119);
  });
});

describe('tab tap', () => {
  it('scrolls to the top on the tab you are on, and goes to the root from deeper in it', () => {
    expect(tabTapAction('/tasks', '/tasks')).toBe('scroll-top');
    expect(tabTapAction('/property/rooms/r1', '/property')).toBe('go-root');
    expect(tabTapAction('/tasks', '/property')).toBe('go-root');
  });
});

describe('sliding along the tab bar', () => {
  const bar = { left: 0, top: 740, width: 375 };
  it('picks the tab under the finger, clamps at the ends and cancels above the bar', () => {
    expect(tabIndexAt(10, 770, bar, 5)).toBe(0);
    expect(tabIndexAt(190, 770, bar, 5)).toBe(2);
    expect(tabIndexAt(400, 770, bar, 5)).toBe(4);
    expect(tabIndexAt(190, 600, bar, 5)).toBeNull();
  });
});
