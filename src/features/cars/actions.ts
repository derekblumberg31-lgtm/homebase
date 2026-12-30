import type { HomeStore } from '../../data/store';
import type { Item, Task } from '../../data/types';
import { dueDateOf } from '../tasks/taskMath';
import { pacedBy } from './miles';

const isThere = (store: HomeStore, task: Task) => store.getSnapshot().tasks.some((t) => t.id === task.id);

/** Saves a car, and works its jobs' dates out again. Says how many open jobs moved, and can put it all back. */
export async function saveCar(store: HomeStore, car: Item) {
  const { items, tasks } = store.getSnapshot();
  const before = items.find((i) => i.id === car.id);
  const jobs = tasks.filter((t) => t.itemId === car.id);
  const paced = jobs.map((task) => ({ ...pacedBy(car.car, task), location: car.name }));
  await store.put('items', car);
  if (jobs.length) await store.putMany('tasks', paced);
  return {
    moved: paced.filter((task, i) => task.status === 'open' && dueDateOf(task).getTime() !== dueDateOf(jobs[i]).getTime()).length,
    undo: async () => {
      // Removed since: putting it back here would leave it without its jobs. Its own Undo brings back both.
      if (!before || !store.getSnapshot().items.some((i) => i.id === car.id)) return;
      await store.put('items', before);
      // A job deleted since stays deleted.
      await store.putMany('tasks', jobs.filter((t) => isThere(store, t)));
    },
  };
}

/** Adds the jobs picked for a car in one write. Undo takes back only the ones that haven't been touched since. */
export async function addUpkeep(store: HomeStore, tasks: Task[]) {
  await store.putMany('tasks', tasks);
  return {
    undo: async () => {
      for (const task of store.getSnapshot().tasks) if (tasks.some((t) => t.id === task.id && t.updatedAt === task.updatedAt)) await store.remove('tasks', task.id);
    },
  };
}

/** Removes a car and its open jobs, which would otherwise keep coming due. Its paperwork and history stay. */
export async function removeCar(store: HomeStore, car: Item) {
  const jobs = store.getSnapshot().tasks.filter((t) => t.itemId === car.id && t.status === 'open');
  await store.remove('items', car.id);
  for (const task of jobs) await store.remove('tasks', task.id);
  return {
    undo: async () => {
      await store.put('items', car);
      await store.putMany('tasks', jobs);
    },
  };
}
