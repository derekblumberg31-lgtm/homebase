import { describe, expect, it } from 'vitest';
import type { ServiceEvent, Task } from '../../data/types';
import { jobsByDay, monthGrid } from './month';

const task = (over: Partial<Task>): Task => ({ id: 't', kind: 'maintenance', name: 'Job', typeId: 'custom', location: '', lastDoneAt: '2026-12-01', intervalDays: 30, recurring: true, status: 'open', createdAt: '', updatedAt: '', ...over });

describe('monthGrid', () => {
  it('covers the month in whole weeks from Sunday', () => {
    const grid = monthGrid(2027, 0);
    expect(grid[0]).toBe('2026-12-27');
    expect(grid.at(-1)).toBe('2027-02-06');
    expect(monthGrid(2026, 1)).toHaveLength(28);
  });
  it('has no repeated or missing day across a clock change', () => {
    expect(new Set(monthGrid(2026, 2)).size).toBe(monthGrid(2026, 2).length);
  });
});

describe('jobsByDay', () => {
  it('shows the next due date once and later runs as repeats', () => {
    const days = jobsByDay([task({ intervalDays: 7 })], [], '2026-12-01', '2026-12-31', '2026-12-02');
    expect([...days.keys()].sort()).toEqual(['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
    expect(days.get('2026-12-08')!.due).toHaveLength(1);
    expect(days.get('2026-12-15')!.repeats).toHaveLength(1);
  });
  it('finds repeats in a month far ahead', () => {
    const days = jobsByDay([task({ intervalDays: 365 })], [], '2028-11-01', '2028-12-31', '2026-12-22');
    expect([...days.keys()]).toEqual(['2028-11-30']);
  });
  it('counts an overdue job’s repeats from today', () => {
    const days = jobsByDay([task({ lastDoneAt: '2026-10-01', intervalDays: 10 })], [], '2026-10-01', '2026-12-31', '2026-12-20');
    expect([...days.keys()].sort()).toEqual(['2026-10-11', '2026-12-30']);
  });
  it('gives Costs every run up to a date, overdue ones included', () => {
    const tasks = [task({ id: 'filter', lastDoneAt: '2026-10-01' }), task({ id: 'tap', recurring: false, dueDate: '2026-12-01' }), task({ id: 'roof', recurring: false, dueDate: '2027-06-01' })];
    const runs = [...jobsByDay(tasks, [], '1970-01-01', '2027-03-20', '2026-12-20').values()].flatMap((day) => [...day.due, ...day.repeats]);
    expect(runs.map((t) => t.id).sort()).toEqual(['filter', 'filter', 'filter', 'filter', 'tap']);
  });
  it('leaves out finished one-offs but shows what was done', () => {
    const event = { id: 'e', date: '2026-12-05', title: 'Fixed tap', createdAt: '' } as ServiceEvent;
    const days = jobsByDay([task({ recurring: false, status: 'done' })], [event], '2026-12-01', '2026-12-31', '2026-12-22');
    expect([...days.keys()]).toEqual(['2026-12-05']);
  });
});
