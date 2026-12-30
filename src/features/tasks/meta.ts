import type { Task, TaskCategory, TaskPriority } from '../../data/types';
import { repeatText } from '../cars/miles';
import { findType } from './presets';

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'High priority',
  normal: 'Normal priority',
  low: 'Low priority',
};

/** Older tasks have no category: use their preset's, or Other. */
export function taskCategory(task: Pick<Task, 'category' | 'typeId'>): TaskCategory {
  if (task.category) return task.category;
  return task.typeId && task.typeId !== 'custom' ? findType(task.typeId).category : 'other';
}

export const taskPriority = (task: Pick<Task, 'priority'>): TaskPriority => task.priority ?? 'normal';

/** The short line under a task's name: which car it's for, then how often. The date, place and cost are on the task's own page. */
export function taskMetaLine(task: Task): string {
  const often = task.recurring ? repeatText(task) : task.kind === 'project' ? 'Project' : task.kind === 'repair' ? 'Repair' : 'One time';
  return [taskCategory(task) === 'vehicle' && task.location, often].filter(Boolean).join(' · ');
}
