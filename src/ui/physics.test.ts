import { describe, expect, it } from 'vitest';
import { isSettled, project, rubberband, runSpring, springAt, velocityTracker, type Spring } from './physics';

describe('gesture physics', () => {
  it('projects momentum forward the way scrolling decelerates', () => {
    expect(project(0)).toBe(0);
    expect(project(1000)).toBeCloseTo(99, 0);
    expect(project(-500)).toBeCloseTo(-49.5, 1);
  });

  it('resists more the further past an edge you drag', () => {
    const near = rubberband(20, 88);
    const far = rubberband(200, 88);
    expect(near).toBeLessThan(20);
    expect(far).toBeLessThan(88 * 0.55 + 1);
    expect(far / 200).toBeLessThan(near / 20);
    expect(rubberband(-40, 300)).toBeLessThan(0);
  });

  it('measures release velocity over the last few moves', () => {
    const t = velocityTracker(100);
    t.add(0, 0);
    t.add(10, 20);
    t.add(40, 50);
    expect(t.velocity()).toBeCloseTo(800, 0);
    t.reset();
    expect(t.velocity()).toBe(0);
  });
});

describe('spring', () => {
  const sample = (spring: Spring, ms = 1500) => Array.from({ length: ms / 4 + 1 }, (_, i) => springAt(spring, (i * 4) / 1000));

  it('starts where it is, at the velocity it was handed', () => {
    const s = springAt({ from: 120, to: 0, velocity: 900 }, 0);
    expect(s.x).toBeCloseTo(120, 6);
    expect(s.v).toBeCloseTo(900, 6);
  });

  it('settles on its target within about half a second at a 0.3s response', () => {
    const end = springAt({ from: 300, to: 0, response: 0.3 }, 0.6);
    expect(Math.abs(end.x)).toBeLessThan(0.5);
    expect(isSettled(springAt({ from: 300, to: 0 }, 1), 0)).toBe(true);
  });

  it('never overshoots from rest, or when the velocity points toward the target without enough to reach it', () => {
    expect(sample({ from: 100, to: 0 }).every((s) => s.x >= -0.001)).toBe(true);
    expect(sample({ from: 100, to: 0, velocity: -300 }).every((s) => s.x >= -0.001)).toBe(true);
    expect(sample({ from: 0, to: 400, velocity: 600 }).every((s) => s.x <= 400.001)).toBe(true);
  });

  it('a run thrown straight at its target arrives and stops there instead of bouncing past it', () => {
    let time = 0;
    const frames: (() => void)[] = [];
    const clock = { now: () => time, request: (cb: () => void) => frames.push(cb), cancel: () => {} };
    const seen: number[] = [];
    let done = 0;
    runSpring({ from: 100, to: 0, velocity: -6000 }, (x) => seen.push(x), () => done++, clock);
    for (let i = 0; i < 200 && done === 0; i++) {
      time += 16;
      frames.shift()?.();
    }
    expect(done).toBe(1);
    expect(Math.min(...seen)).toBe(0);
  });

  it('keeps the position continuous as velocity carries through (no jump at release)', () => {
    const states = sample({ from: 200, to: 0, velocity: 1200 }, 300);
    for (let i = 1; i < states.length; i++) expect(Math.abs(states[i].x - states[i - 1].x)).toBeLessThan(10);
  });

  it('moves with the release velocity first: a flick away from the target keeps going before it turns', () => {
    const states = sample({ from: 50, to: 0, velocity: 2000 }, 200);
    expect(states[5].x).toBeGreaterThan(50);
  });

  it('runs on a clock, reports its live state, and stops when settled', () => {
    let time = 0;
    const frames: (() => void)[] = [];
    const clock = { now: () => time, request: (cb: () => void) => frames.push(cb), cancel: () => {} };
    const seen: number[] = [];
    let done = 0;
    const run = runSpring({ from: 100, to: 0 }, (x) => seen.push(x), () => done++, clock);
    for (let i = 0; i < 400 && done === 0; i++) {
      time += 16;
      frames.shift()?.();
      if (i === 5) expect(Math.abs(run.state().x - seen[seen.length - 1])).toBeLessThan(1e-9);
    }
    expect(done).toBe(1);
    expect(seen[seen.length - 1]).toBe(0);
    expect(seen.length).toBeGreaterThan(5);
  });

  it('stop() ends it without calling onDone', () => {
    const frames: (() => void)[] = [];
    const clock = { now: () => 0, request: (cb: () => void) => frames.push(cb), cancel: () => {} };
    let done = 0;
    const run = runSpring({ from: 10, to: 0 }, () => {}, () => done++, clock);
    run.stop();
    frames.shift()?.();
    expect(done).toBe(0);
  });
});
