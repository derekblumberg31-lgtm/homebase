import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import type { Task } from '../../data/types';
import { readFlag, writeFlag } from '../../lib/deviceFlags';
import { useCloseLink } from '../../lib/useCloseLink';
import { Segmented } from '../../ui/controls';
import { Plus } from '../../ui/Icons';
import { EmptyState, Group, Page, Section } from '../../ui/layout';
import { useToast } from '../../ui/overlays';
import { HomeStatusLine } from '../home/HomeStatusLine';
import { HouseDrawing } from '../home/HouseDrawing';
import { currentSeason, homeStatusFor, homeTitle, skyAt } from '../home/insights';
import { StarterJobs } from '../home/StarterJobs';
import { TaskRow } from './components';
import { CalendarView } from './CalendarView';
import { CostsView } from './CostsView';
import { addTask } from './actions';
import { asTaskSort, groupTasks, STATUS_LABEL, TASK_SORTS, type OpenStatus } from './sort';
import { StatusBar } from './StatusBar';
import { TaskForm, type TaskDraft } from './TaskForm';
import { withInfo } from './taskMath';
import { useTaskActions } from './useTaskActions';

type View = 'list' | 'calendar' | 'costs';

/** The opening screen: the house, how its jobs stand, and every open job counting down, soonest first unless sorted another way. */
export function TasksPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const now = useNow();
  const { complete } = useTaskActions();
  const [params, setParams] = useSearchParams();
  const closeLink = useCloseLink();
  const asked = params.get('view');
  // 'schedule' is the calendar's old address.
  const view: View = asked === 'calendar' || asked === 'schedule' ? 'calendar' : asked === 'costs' ? 'costs' : 'list';
  const [sort, setSort] = useState(() => asTaskSort(readFlag('homebase:task-sort')));
  const [picked, setPicked] = useState<OpenStatus | null>(null);
  // Other areas (quick add, Homie, rooms, inventory) open a prefilled form with ?new=1.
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
          intervalDays: Number(params.get('every')) || undefined,
          miles: Number(params.get('miles')) || undefined,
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
  // Finishing the last job in the picked state shows everything again, not an empty list.
  const status = items.some((item) => item.info.status === picked) ? picked : null;
  const groups = groupTasks(status ? items.filter((item) => item.info.status === status) : items, sort, data.rooms);
  const standing = useMemo(() => homeStatusFor(data, now), [data, now]);
  const sky = skyAt(now);
  const season = currentSeason(now);
  const list = useRef<HTMLDivElement>(null);

  /** The starter jobs give way to the list they made: show it from the top, and take focus there. */
  function onStarted() {
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      (list.current ?? document.getElementById('main'))?.focus({ preventScroll: true });
    });
  }

  function setView(next: View) {
    const p = new URLSearchParams(params);
    p.set('view', next);
    setParams(p, { replace: true });
  }

  function closeForm() {
    setForm(null);
    if (params.get('new')) closeLink();
  }

  async function save(task: Task) {
    await addTask(store, task);
    closeForm();
    toast(`${task.name} added`);
  }

  const sortBy = items.length > 1 && (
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
  );

  return (
    <Page
      title={homeTitle(data.property?.nickname)}
      docTitle="Tasks"
      subtitle={standing && <HomeStatusLine status={standing} />}
      scene={{ sky, season, drawing: <HouseDrawing dark={standing?.waiting} sky={sky} season={season} /> }}
      search
      actions={
        <button type="button" className="round-button is-add" aria-label="Add task" onClick={() => setForm({})}>
          <Plus size={20} />
        </button>
      }
    >
      {(data.tasks.length > 0 || view === 'costs') && (
        <div className="section task-tools">
          <Segmented<View>
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'list', label: 'List' },
              { value: 'calendar', label: 'Calendar' },
              { value: 'costs', label: 'Costs' },
            ]}
          />
          {view === 'list' && items.length > 1 && <StatusBar items={items} value={status} onChange={setPicked} />}
        </div>
      )}

      {view === 'costs' ? (
        <CostsView tasks={open} allTasks={data.tasks} serviceEvents={data.serviceEvents} systems={data.systems} items={data.items} now={now} />
      ) : data.tasks.length === 0 ? (
        <StarterJobs onAdded={onStarted} />
      ) : view === 'calendar' ? (
        <CalendarView now={now} onDone={(t) => complete(t)} onAdd={(dueDate) => setForm({ dueDate })} />
      ) : (
        <div className="task-list" ref={list} tabIndex={-1}>
          {/* Keyed by place, so the menu in the first heading keeps focus when the sort changes the headings. */}
          {groups.map((group, index) => (
            <Section key={index} title={status && sort === 'deadline' ? STATUS_LABEL[status] : group.title} aside={index === 0 && sortBy}>
              {index === 0 && data.serviceEvents.length === 0 && (
                <p className="section-hint">
                  <span className="hint-touch">Tap a ring or swipe left to mark a job done.</span>
                  <span className="hint-pointer">Click a ring to mark a job done.</span>
                </p>
              )}
              <Group>
                {group.items.map(({ task, info }) => (
                  <TaskRow key={task.id} task={task} info={info} onDone={() => complete(task)} />
                ))}
              </Group>
            </Section>
          ))}

          {open.length === 0 && (
            <div className="section">
              <EmptyState
                title="All caught up"
                body="Add the next task when it comes up."
                action={{ label: 'Add a task', onClick: () => setForm({}) }}
                secondary={{ label: 'See what’s been done', to: '/records/service-history' }}
              />
            </div>
          )}
        </div>
      )}

      {form && (
        <TaskForm
          key={newKey || 'form'}
          draft={form}
          onClose={closeForm}
          onSave={save}
        />
      )}
    </Page>
  );
}
