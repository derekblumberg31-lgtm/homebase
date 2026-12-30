import { describe, expect, it } from 'vitest';
import type { Task } from '../../data/types';
import { toDateInput } from '../../lib/dates';
import { presetCostHint } from './presets';
import { annualCost, compareUrgency, countdownText, dueDateOf, getTaskInfo, lastDoneKnown, ringOf, withInfo } from './taskMath';

const now = new Date(2026, 9, 27, 12).getTime();
const daysAgo = (n: number) => toDateInput(new Date(2026, 9, 27 - n));

function task(partial: Partial<Task>): Task {
  return {
    id: partial.id ?? 't',
    kind: 'maintenance',
    name: 'Swap HVAC filter',
    typeId: 'custom',
    location: 'Hallway',
    lastDoneAt: daysAgo(0),
    intervalDays: 90,
    recurring: true,
    status: 'open',
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

describe('getTaskInfo', () => {
  it('counts down to the next repeat of a recurring task', () => {
    const info = getTaskInfo(task({ lastDoneAt: daysAgo(80), intervalDays: 90 }), now);
    expect(info.daysLeft).toBe(10);
    expect(info.status).toBe('due');
  });

  it('marks a task overdue the day after it was due', () => {
    expect(getTaskInfo(task({ lastDoneAt: daysAgo(91), intervalDays: 90 }), now).status).toBe('overdue');
  });

  it('uses the due date for one-off repairs', () => {
    const info = getTaskInfo(task({ recurring: false, kind: 'repair', dueDate: toDateInput(new Date(2026, 10, 30)) }), now);
    expect(info.daysLeft).toBe(34);
    expect(info.status).toBe('healthy');
  });

  it('reports finished one-offs as done', () => {
    expect(getTaskInfo(task({ recurring: false, status: 'done', dueDate: daysAgo(3) }), now).status).toBe('done');
  });
});

describe('countdownText', () => {
  it('counts days while they help, then months, then years', () => {
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(0), intervalDays: 730 }), now))).toBe('2 years');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(30), intervalDays: 365 }), now))).toBe('11 months');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(0), intervalDays: 60 }), now))).toBe('2 months');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(49), intervalDays: 90 }), now))).toBe('41 days');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(0), intervalDays: 5 }), now))).toBe('5 days');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(1), intervalDays: 2 }), now))).toBe('Tomorrow');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(3), intervalDays: 3 }), now))).toBe('Today');
    expect(countdownText(getTaskInfo(task({ lastDoneAt: daysAgo(12), intervalDays: 10 }), now))).toBe('2 days over');
  });
});

describe('ringOf', () => {
  const ring = (doneAgo: number, every: number, over: Partial<Task> = {}) => {
    const t = task({ lastDoneAt: daysAgo(doneAgo), intervalDays: every, ...over });
    const { total, left } = ringOf(t, getTaskInfo(t, now));
    return `${left}/${total}`;
  };

  it('has a segment per day, week, month, quarter or year, and lights the ones still left', () => {
    expect(ring(6, 7)).toBe('1/7');
    expect(ring(49, 90)).toBe('6/13');
    expect(ring(30, 365)).toBe('11/12');
    expect(ring(0, 730)).toBe('8/8');
    expect(ring(365, 3650)).toBe('9/10');
  });

  it('is full the day a job starts over, keeps one segment to the last day, and closes once late', () => {
    expect(ring(0, 90)).toBe('13/13');
    expect(ring(89, 90)).toBe('1/13');
    expect(ring(90, 90)).toBe('1/13');
    expect(ring(91, 90)).toBe('1/1');
  });

  it('counts a one-off from the day it was added, against a week at least, and never breaks on odd dates', () => {
    expect(ring(4, 0, { recurring: false, dueDate: toDateInput(new Date(2026, 9, 27 + 6)) })).toBe('6/10');
    expect(ring(0, 0, { recurring: false, dueDate: daysAgo(-1) })).toBe('1/7');
    expect(ring(0, 0, { recurring: false, dueDate: daysAgo(0) })).toBe('1/7');
    expect(ring(-40, 0, { recurring: false, dueDate: toDateInput(new Date(2026, 9, 27 + 3)) })).toBe('3/7');
    expect(ring(0, 365 * 40)).toBe('14/14');
  });
});

describe('ordering and cost', () => {
  it('sorts overdue first, then soonest', () => {
    const items = withInfo(
      [
        task({ id: 'later', lastDoneAt: daysAgo(0), intervalDays: 200 }),
        task({ id: 'over', lastDoneAt: daysAgo(100), intervalDays: 90 }),
        task({ id: 'soon', lastDoneAt: daysAgo(85), intervalDays: 90 }),
      ],
      now,
    ).sort(compareUrgency);
    expect(items.map((item) => item.task.id)).toEqual(['over', 'soon', 'later']);
  });

  it('annualises recurring costs and ignores one-offs', () => {
    expect(annualCost(task({ cost: 24, intervalDays: 90 }))).toBeCloseTo(97.33, 1);
    expect(annualCost(task({ cost: 500, recurring: false }))).toBe(0);
  });
});

describe('a recurring job whose last-done date is unknown', () => {
  const unknown = (dueDate: string) => task({ lastDoneAt: '2026-10-27', dueDate, intervalDays: 365 });

  it('is first due on its due date, not counted from the day it was added', () => {
    const info = getTaskInfo(unknown('2026-11-10'), now);
    expect(info.daysLeft).toBe(14);
    expect(info.status).toBe('healthy');
    expect(info.percentUsed).toBe(0);
  });

  it('is due, in neutral terms, on and just before its due date', () => {
    const info = getTaskInfo(unknown('2026-10-27'), now);
    expect(info.status).toBe('due');
    expect(countdownText(info)).toBe('Today');
    expect(getTaskInfo(unknown('2026-11-03'), now).status).toBe('due');
  });

  it('is overdue once its due date has passed', () => {
    expect(getTaskInfo(unknown('2026-10-24'), now).status).toBe('overdue');
  });

  it('knows when last done is recorded', () => {
    expect(lastDoneKnown({ recurring: true, dueDate: '2026-11-10' })).toBe(false);
    expect(lastDoneKnown({ recurring: true, dueDate: undefined })).toBe(true);
    expect(lastDoneKnown({ recurring: false, dueDate: '2026-11-10' })).toBe(true);
  });
});

describe('presetCostHint', () => {
  it('shows a typical cost as a hint only while the cost is empty', () => {
    expect(presetCostHint('gutters', '')).toBe('Often about $25');
    expect(presetCostHint('gutters', '40')).toBeUndefined();
    expect(presetCostHint('custom', '')).toBeUndefined();
  });
});

describe('dueDateOf', () => {
  it('prefers a moved date, then the first-due date, then last done plus the interval', () => {
    const base = { lastDoneAt: '2026-10-01', intervalDays: 90 };
    expect(toDateInput(dueDateOf(task({ ...base, dueDate: '2026-11-05', nextDue: '2026-11-12' })))).toBe('2026-11-12');
    expect(toDateInput(dueDateOf(task({ ...base, dueDate: '2026-11-05' })))).toBe('2026-11-05');
    expect(toDateInput(dueDateOf(task(base)))).toBe('2026-12-30');
  });

  it('keeps a recurring first-due date instead of pushing it a full interval away', () => {
    const notSure = task({ lastDoneAt: daysAgo(0), intervalDays: 365, dueDate: '2026-11-03' });
    expect(toDateInput(dueDateOf(notSure))).toBe('2026-11-03');
    expect(getTaskInfo(notSure, now).daysLeft).toBe(7);
  });

  it('uses a one-off due date, and a snooze moves a one-off too', () => {
    const repair = task({ recurring: false, kind: 'repair', dueDate: '2026-11-01' });
    expect(toDateInput(dueDateOf(repair))).toBe('2026-11-01');
    expect(toDateInput(dueDateOf({ ...repair, nextDue: '2026-11-08' }))).toBe('2026-11-08');
  });

  it('keeps last done unknown after a snooze', () => {
    const snoozed = task({ dueDate: '2026-11-03', nextDue: '2026-11-10' });
    expect(lastDoneKnown(snoozed)).toBe(false);
    expect(getTaskInfo(snoozed, now).percentUsed).toBe(0);
  });
});
