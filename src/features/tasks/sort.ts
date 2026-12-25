import type { Room, TaskPriority } from '../../data/types';
import { PRIORITY_LABEL, taskPriority } from './meta';
import { compareUrgency, type TaskItem, type TaskStatus } from './taskMath';

export const TASK_SORTS = [
  { value: 'urgency', label: 'Urgency' },
  { value: 'priority', label: 'Priority' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'cost', label: 'Cost' },
  { value: 'room', label: 'Room' },
  { value: 'newest', label: 'Newest' },
] as const;
export type TaskSort = (typeof TASK_SORTS)[number]['value'];

export const asTaskSort = (value: string | null): TaskSort => TASK_SORTS.find((sort) => sort.value === value)?.value ?? 'urgency';

/** An open job's three states, in the order the status bar shows them. */
export const STATUS_LABEL = { overdue: 'Overdue', due: 'Due soon', healthy: 'On track' } as const satisfies Partial<Record<TaskStatus, string>>;
export type OpenStatus = keyof typeof STATUS_LABEL;
export const OPEN_STATUSES = Object.keys(STATUS_LABEL) as OpenStatus[];

export interface TaskGroup {
  title: string;
  items: TaskItem[];
}

const PRIORITIES: TaskPriority[] = ['high', 'normal', 'low'];
/** High is the only priority a row shows, so it's the only one that may break date order. */
const highFirst = (a: TaskItem, b: TaskItem) => Number(taskPriority(b.task) === 'high') - Number(taskPriority(a.task) === 'high');
const byDeadline = (a: TaskItem, b: TaskItem) => a.info.dueDate.getTime() - b.info.dueDate.getTime();

/** Orders the open jobs and splits them under headings that say why they are in that order. Empty groups are left out. */
export function groupTasks(items: TaskItem[], sort: TaskSort, now: number, rooms: Pick<Room, 'id' | 'name'>[]): TaskGroup[] {
  const soonest = [...items].sort(compareUrgency);
  const pick = (title: string, test: (item: TaskItem) => boolean, order?: (a: TaskItem, b: TaskItem) => number): TaskGroup => {
    const found = soonest.filter(test);
    return { title, items: order ? found.sort(order) : found };
  };
  const groups = (): TaskGroup[] => {
    switch (sort) {
      case 'urgency':
        return OPEN_STATUSES.map((status) => pick(STATUS_LABEL[status], (item) => item.info.status === status, highFirst));
      case 'priority':
        return PRIORITIES.map((priority) => pick(PRIORITY_LABEL[priority], (item) => taskPriority(item.task) === priority));
      case 'deadline': {
        const date = new Date(now);
        const nextMonth = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
        const soon = (item: TaskItem) => item.info.dueDate.getTime() < nextMonth;
        return [pick('This month', soon, byDeadline), pick('Later', (item) => !soon(item), byDeadline)];
      }
      case 'cost':
        return [pick('Highest cost first', (item) => Boolean(item.task.cost), (a, b) => b.task.cost! - a.task.cost!), pick('No cost added', (item) => !item.task.cost)];
      case 'room': {
        const known = new Set(rooms.map((room) => room.id));
        return [
          ...[...rooms].sort((a, b) => a.name.localeCompare(b.name)).map((room) => pick(room.name, (item) => item.task.roomId === room.id)),
          pick('No room set', (item) => !item.task.roomId || !known.has(item.task.roomId)),
        ];
      }
      case 'newest':
        return [pick('Newest first', () => true, (a, b) => b.task.createdAt.localeCompare(a.task.createdAt))];
    }
  };
  return groups().filter((group) => group.items.length > 0);
}
