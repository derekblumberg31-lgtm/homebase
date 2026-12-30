import { describe, expect, it } from 'vitest';
import type { Task } from '../../data/types';
import { toDateInput } from '../../lib/dates';
import { asTaskSort, groupTasks, TASK_SORTS } from './sort';
import { withInfo } from './taskMath';

const now = new Date(2026, 9, 20, 12).getTime();
const job = (id: string, dueIn: number, extra: Partial<Task> = {}): Task => ({
  id,
  kind: 'repair',
  name: id,
  typeId: 'custom',
  location: '',
  lastDoneAt: toDateInput(new Date(2026, 9, 1)),
  intervalDays: 30,
  dueDate: toDateInput(new Date(2026, 9, 20 + dueIn)),
  recurring: false,
  status: 'open',
  createdAt: '2026-10-01',
  updatedAt: '',
  ...extra,
});

const items = withInfo(
  [
    job('later', 40, { cost: 20, createdAt: '2026-10-09' }),
    job('soon', 3, { roomId: 'k', priority: 'low' }),
    job('late', -9, { roomId: 'gone' }),
    job('late-high', -1, { priority: 'high', cost: 300, roomId: 'b' }),
    job('fine', 9),
  ],
  now,
);
const rooms = [
  { id: 'k', name: 'Kitchen' },
  { id: 'b', name: 'Bathroom' },
];
const shape = (sort: Parameters<typeof groupTasks>[1]) => groupTasks(items, sort, rooms).map((g) => [g.title, ...g.items.map((i) => i.task.id)]);

describe('groupTasks', () => {
  it('sorts by urgency, with high priority first inside each state', () => {
    expect(shape('urgency')).toEqual([['Overdue', 'late-high', 'late'], ['Due soon', 'soon'], ['On track', 'fine', 'later']]);
  });

  it('keeps low priority in date order, because the row doesn’t show it', () => {
    const [group] = groupTasks(withInfo([job('normal', 60), job('low', 20, { priority: 'low' })], now), 'urgency', rooms);
    expect(group.items.map((i) => i.task.id)).toEqual(['low', 'normal']);
  });

  it('sorts by priority, most urgent first inside each, and leaves out empty groups', () => {
    expect(shape('priority')).toEqual([['High priority', 'late-high'], ['Normal priority', 'late', 'fine', 'later'], ['Low priority', 'soon']]);
    expect(groupTasks([], 'priority', rooms)).toEqual([]);
  });

  it('lists everything by date alone, soonest first', () => {
    expect(shape('deadline')).toEqual([['All tasks', 'late', 'late-high', 'soon', 'fine', 'later']]);
  });

  it('sorts by cost, room and newest without losing a job', () => {
    expect(shape('cost')).toEqual([['Highest cost first', 'late-high', 'later'], ['No cost added', 'late', 'soon', 'fine']]);
    // A deleted room's jobs still show.
    expect(shape('room')).toEqual([['Bathroom', 'late-high'], ['Kitchen', 'soon'], ['No room set', 'late', 'fine', 'later']]);
    expect(shape('newest')[0][1]).toBe('later');
    for (const { value } of TASK_SORTS) expect(shape(value).flatMap((g) => g.slice(1))).toHaveLength(items.length);
  });

  it('opens soonest first, and keeps what someone picked', () => {
    expect(asTaskSort('nonsense')).toBe('deadline');
    expect(asTaskSort(null)).toBe('deadline');
    expect(asTaskSort('urgency')).toBe('urgency');
  });
});
