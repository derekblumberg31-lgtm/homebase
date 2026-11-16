import { describe, expect, it } from 'vitest';
import { recallScroll, rememberScroll, tabTapAction } from './scrollMemory';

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
    expect(tabTapAction('/home', '/property')).toBe('go-root');
  });
});
