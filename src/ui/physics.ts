/**
 * Gesture physics, after Apple's "Designing Fluid Interfaces" (WWDC 2018): decide where a drag is
 * going from its release velocity, and resist progressively past an edge instead of stopping hard.
 */

/** How far momentum carries a release, in px. 0.998 feels like scrolling; 0.99 is snappier. */
export function project(velocity: number, decelerationRate = 0.99): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Past a boundary, follow less and less the further the pointer goes. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** Keeps the last few pointer positions so the release velocity (px/s) is known. */
export function velocityTracker(windowMs = 90) {
  let samples: { v: number; t: number }[] = [];
  return {
    reset() {
      samples = [];
    },
    add(value: number, t = performance.now()) {
      samples.push({ v: value, t });
      while (samples.length > 2 && t - samples[0].t > windowMs) samples.shift();
    },
    velocity(): number {
      if (samples.length < 2) return 0;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = last.t - first.t;
      return dt > 0 ? ((last.v - first.v) / dt) * 1000 : 0;
    },
  };
}

/** A spring that settles without overshoot. `response` is how long it takes to get there, in seconds. */
export interface Spring {
  from: number;
  to: number;
  /** Starting velocity in px/s: the finger's velocity at release, so the motion carries on from the drag. */
  velocity?: number;
  response?: number;
}

export interface SpringState {
  x: number;
  v: number;
}

/**
 * Where a critically damped spring is, and how fast it is moving, `t` seconds in. The closed form is
 * x(t) = to + (a + b t) e^(-w t), with w = 2 pi / response, a = from - to and b = v0 + w a.
 * Damping ratio 1 means it can never pass its target, whatever the starting velocity.
 */
export function springAt({ from, to, velocity = 0, response = 0.3 }: Spring, t: number): SpringState {
  const w = (2 * Math.PI) / response;
  const a = from - to;
  const b = velocity + w * a;
  const decay = Math.exp(-w * t);
  return { x: to + (a + b * t) * decay, v: (b - w * (a + b * t)) * decay };
}

/** Close enough to stop: under half a pixel from the target and moving slower than 5 px/s. */
export function isSettled(state: SpringState, to: number): boolean {
  return Math.abs(state.x - to) < 0.5 && Math.abs(state.v) < 5;
}

export interface SpringRun {
  /** Where it is and how fast it is going right now, so a grab can carry on from here. */
  state(): SpringState;
  /** Stops where it is. */
  stop(): void;
}

interface Clock {
  now(): number;
  request(callback: () => void): number;
  cancel(handle: number): void;
}

const browserClock: Clock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

/**
 * Runs a spring on requestAnimationFrame. `onFrame` writes the value straight to the element; `onDone` fires once, when it settles.
 * A critically damped spring can still pass its target if it is thrown at it, so a run ends the moment it reaches the target
 * from the side it started on: it arrives, it never bounces.
 */
export function runSpring(spring: Spring, onFrame: (x: number) => void, onDone?: () => void, clock: Clock = browserClock): SpringRun {
  const start = clock.now();
  let current: SpringState = { x: spring.from, v: spring.velocity ?? 0 };
  let handle = 0;
  let stopped = false;
  const side = Math.sign(spring.from - spring.to);
  function frame() {
    if (stopped) return;
    current = springAt(spring, (clock.now() - start) / 1000);
    const crossed = side !== 0 && side * (current.x - spring.to) <= 0;
    if (crossed || isSettled(current, spring.to)) {
      current = { x: spring.to, v: 0 };
      stopped = true;
      onFrame(spring.to);
      onDone?.();
      return;
    }
    onFrame(current.x);
    handle = clock.request(frame);
  }
  handle = clock.request(frame);
  return {
    state: () => current,
    stop() {
      stopped = true;
      clock.cancel(handle);
    },
  };
}
