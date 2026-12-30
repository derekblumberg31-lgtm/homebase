import { describe, expect, it } from 'vitest';
import { formatEvery, parseCurrency } from './dates';

describe('formatEvery', () => {
  it('is one word for a single unit', () => {
    expect([1, 7, 30, 365].map(formatEvery)).toEqual(['Daily', 'Weekly', 'Monthly', 'Yearly']);
  });

  it('keeps the count otherwise', () => {
    expect(formatEvery(90)).toBe('Every 3 months');
    expect(formatEvery(730)).toBe('Every 2 years');
    expect(formatEvery(10)).toBe('Every 10 days');
  });
});

describe('parseCurrency', () => {
  it('reads money the way people type it, and says when it can’t', () => {
    expect(['$1,299.50', ' 120 ', '0', '1 200'].map(parseCurrency)).toEqual([1299.5, 120, 0, 1200]);
    expect(['', '  ', '$'].map(parseCurrency)).toEqual([undefined, undefined, undefined]);
    expect(['-5', 'about 50', 'Infinity'].map(parseCurrency)).toEqual([null, null, null]);
  });
});
