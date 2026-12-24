import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import type { Task } from '../../data/types';
import { formatCurrency } from '../../lib/dates';
import { readFlag, writeFlag } from '../../lib/deviceFlags';
import { SearchField, Segmented } from '../../ui/controls';
import { Plus } from '../../ui/Icons';
import { EmptyState, Group, Page, Section } from '../../ui/layout';
import { useToast } from '../../ui/overlays';
import { TaskRow } from './components';
import { CalendarView } from './CalendarView';
import { CostsView } from './CostsView';
import { addTask } from './actions';
import { asTaskSort, groupTasks, TASK_SORTS, type OpenStatus } from './sort';
import { StatusBar } from './StatusBar';
import { TaskForm, type TaskDraft } from './TaskForm';
import { annualCost, withInfo, type TaskItem } from './taskMath';
import { useTaskActions } from './useTaskActions';

type View = 'list' | 'calendar' | 'costs';
const SEARCH_AT = 6;

/** Maintenance Planner: everything the home needs, most urgent first unless sorted another way. */
export function TasksPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const now = useNow();
  const { complete } = useTaskActions();
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  // 'schedule' is the calendar's old address.
  const view: View = asked === 'calendar' || asked === 'schedule' ? 'calendar' : asked === 'costs' ? 'costs' : 'list';
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(() => asTaskSort(readFlag('homebase:task-sort')));
  const [picked, setPicked] = useState<OpenStatus | null>(null);
  // Other areas (Home, quick add, the Assistant, rooms, inventory) open a prefilled form with ?new=1.
  const draftFromParams = (): TaskDraft | null =>
    params.get('new')
      ? {
          kind: (params.get('kind') as Task['kind']) ?? undefined,
          systemId: params.get('systemId') ?? undefined,
          location: params.get('location') ?? undefined,
          dueDate: params.get('due') ?? undefined,
          priority: (params.get('priority') as Task['priority']) ?? undefined,
          name: params.get('name') ?? undefined,
          roomId: params.get('roomId') ?? undefined,
          itemId: params.get('itemId') ?? undefined,
          notes: params.get('notes') ?? undefined,
        }
      : null;
  const [form, setForm] = useState<TaskDraft | null>(draftFromParams);
  const newKey = params.get('new') ? params.toString() : '';
  useEffect(() => {
    if (newKey) setForm(draftFromParams());
    // Only a new ?new= link should open the form; draftFromParams reads the same params.
  }, [newKey]);

  const open = useMemo(() => data.tasks.filter((task) => task.status === 'open'), [data.tasks]);
  const items = useMemo(() => withInfo(open, now), [open, now]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(({ task }) => [task.name, task.location, task.notes ?? ''].some((v) => v.toLowerCase().includes(needle)));
  }, [items, query]);

  // Finishing the last job in the picked state shows everything again, not an empty list.
  const status = visible.some((item) => item.info.status === picked) ? picked : null;
  const groups = groupTasks(status ? visible.filter((item) => item.info.status === status) : visible, sort, now, data.rooms);
  const yearly = open.reduce((sum, task) => sum + annualCost(task), 0);

  function setView(next: View) {
    const p = new URLSearchParams(params);
    p.set('view', next);
    setParams(p, { replace: true });
  }

  async function save(task: Task) {
    await addTask(store, task);
    setForm(null);
    if (params.get('new')) setParams({}, { replace: true });
    toast(`${task.name} added`);
  }

  const summary = open.length
    ? [
        `${open.length} ${open.length === 1 ? 'task' : 'tasks'}`,
        yearly > 0 ? `${formatCurrency(Math.round(yearly))} a year` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <Page
      title="Tasks"
      subtitle={summary}
      profile
      actions={
        <button type="button" className="round-button is-add" aria-label="Add task" onClick={() => setForm({})}>
          <Plus size={20} />
        </button>
      }
    >
      {data.tasks.length > 0 && (
        <div className="section">
          <Segmented<View>
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'list', label: 'Planner' },
              { value: 'calendar', label: 'Calendar' },
              { value: 'costs', label: 'Costs' },
            ]}
          />
        </div>
      )}

      {data.tasks.length === 0 && (
        <div className="section">
          <EmptyState
            title="Nothing to keep track of yet"
            body="Add the jobs your home needs, like filters, gutters or a leaky tap, and Homebase counts down to each one."
            action={{ label: 'Add a task', onClick: () => setForm({}) }}
          />
        </div>
      )}

      {view === 'list' && open.length > 0 && (
        <>
          <div className="section task-tools">
            {open.length >= SEARCH_AT && <SearchField value={query} onChange={setQuery} label="Search tasks" placeholder="Search tasks or rooms" />}
            {visible.length > 0 && <StatusBar items={visible} value={status} onChange={setPicked} />}
            {visible.length > 1 && (
              <label className="sort-by">
                Sort by
                <select
                  value={sort}
                  onChange={(event) => {
                    const next = asTaskSort(event.target.value);
                    setSort(next);
                    writeFlag('homebase:task-sort', next);
                  }}
                >
                  {TASK_SORTS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {groups.map((group, index) => (
            <TaskList key={group.title} title={group.title} items={group.items} now={now} aside={String(group.items.length)} onDone={(t) => complete(t)} featureFirst={index === 0 && (sort === 'urgency' || sort === 'deadline')} />
          ))}
          {visible.length === 0 && (
            <div className="section">
              <EmptyState inline title={`Nothing matches “${query.trim()}”`} body="Try a room or part of the task name." />
            </div>
          )}
          <p className="local-note">
            <span className="hint-touch">Tap the circle or swipe left to mark a task done.</span>
            <span className="hint-pointer">Click the circle to mark a task done.</span>
          </p>
        </>
      )}

      {view === 'list' && open.length === 0 && data.tasks.length > 0 && (
        <div className="section">
          <EmptyState title="All caught up" body="Every task is done. Add the next one when it comes up." action={{ label: 'Add a task', onClick: () => setForm({}) }} />
        </div>
      )}

      {view === 'calendar' && data.tasks.length > 0 && <CalendarView now={now} onDone={(t) => complete(t)} onAdd={(dueDate) => setForm({ dueDate })} />}
      {view === 'costs' && <CostsView tasks={open} allTasks={data.tasks} serviceEvents={data.serviceEvents} systems={data.systems} items={data.items} now={now} />}

      {form && (
        <TaskForm
          key={newKey || 'form'}
          draft={form}
          onClose={() => {
            setForm(null);
            if (params.get('new')) setParams({}, { replace: true });
          }}
          onSave={save}
        />
      )}
    </Page>
  );
}

function TaskList({ title, items, now, aside, onDone, featureFirst = false }: { title: string; items: TaskItem[]; now: number; aside: string; onDone: (task: Task) => Promise<boolean>; featureFirst?: boolean }) {
  if (items.length === 0) return null;
  return (
    <Section title={title} aside={aside}>
      <Group>
        {items.map(({ task, info }, index) => (
          <TaskRow key={task.id} task={task} info={info} now={now} featured={featureFirst && index === 0} onDone={() => onDone(task)} />
        ))}
      </Group>
    </Section>
  );
}
