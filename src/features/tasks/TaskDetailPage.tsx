import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { formatCurrency, formatDate } from '../../lib/dates';
import { Calendar, Check, Clock } from '../../ui/Icons';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Confirm, useToast } from '../../ui/overlays';
import { removeTask, rescheduleTask, snoozeTask } from './actions';
import { downloadCalendar } from '../../lib/calendar';
import { TextField } from '../../ui/controls';
import { Sheet, SheetCancel } from '../../ui/overlays';
import { toDateInput, addDays } from '../../lib/dates';
import { aboutMiles, repeatText } from '../cars/miles';
import { StillCovered } from '../records/CoverParts';
import { CompleteSheet } from './CompleteSheet';
import { Ring } from './components';
import { TaskForm } from './TaskForm';
import { PRIORITY_LABEL, taskCategory, taskPriority } from './meta';
import { CATEGORY_META } from './presets';
import { annualCost, countdownParts, getTaskInfo, lastDoneKnown } from './taskMath';
import { useTaskActions } from './useTaskActions';

export function TaskDetailPage() {
  const { taskId } = useParams();
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const { complete } = useTaskActions();
  const [editing, setEditing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [newDate, setNewDate] = useState('');

  const task = data.tasks.find((t) => t.id === taskId);
  if (!task) {
    return (
      <Page title="Task" back={{ to: '/tasks', label: 'Tasks' }}>
        <div className="section">
          <EmptyState primary title="This task isn’t here" body="It may have been deleted, or it lives on another device." action={{ label: 'Back to Tasks', to: '/tasks' }} />
        </div>
      </Page>
    );
  }

  const info = getTaskInfo(task, now);
  const left = countdownParts(info);
  const history = data.serviceEvents.filter((e) => e.taskId === task.id).sort((a, b) => b.date.localeCompare(a.date));
  const room = data.rooms.find((r) => r.id === task.roomId);
  const item = data.items.find((i) => i.id === task.itemId);
  const yearly = annualCost(task);

  function undoMove(undo: () => Promise<unknown>) {
    undo().then(
      () => toast('Undone'),
      () => toast('That wasn’t undone. Try again.', { tone: 'error' }),
    );
  }

  function exportCalendar() {
    try {
      downloadCalendar([task!], `${task!.name.replace(/[^\w]+/g, '-').toLowerCase()}.ics`);
    } catch {
      toast('The calendar file couldn’t be saved. Try again.', { tone: 'error' });
    }
  }
  const kindLabel = task.kind === 'maintenance' ? 'Maintenance' : task.kind === 'repair' ? 'Repair' : 'Project';

  return (
    <Page title={task.name} subtitle={[kindLabel, task.location].filter(Boolean).join(' · ')} back={{ to: '/tasks', label: 'Tasks' }} compact actions={<button type="button" className="button is-quiet" onClick={() => setEditing(true)}>Edit</button>}>
      <div className="detail-hero">
        <Ring task={task} info={info} large>
          <span className="ring-words">
            {left.value !== null && <b>{left.value} </b>}
            {left.value === null ? left.label : left.label.slice(`${left.value} `.length)}
          </span>
        </Ring>
      </div>

      {task.kind === 'repair' && task.status === 'open' && <StillCovered systemId={task.systemId} itemId={task.itemId} />}

      {task.status === 'open' && (
        <div className="button-stack task-actions">
          <button type="button" className="button is-primary is-block" onClick={() => setCompleting(true)}>
            <Check size={18} />
            Mark done
          </button>
          <div className="button-row">
            <button
              type="button"
              className="button is-quiet"
              onClick={async () => {
                try {
                  const { nextDue, undo } = await snoozeTask(store, task, 7, now);
                  toast(`Snoozed to ${formatDate(nextDue, false)}`, { action: { label: 'Undo', run: () => undoMove(undo) } });
                } catch {
                  toast('That wasn’t saved. Try again.', { tone: 'error' });
                }
              }}
            >
              <Clock size={18} /> Snooze a week
            </button>
            <button
              type="button"
              className="button is-quiet"
              onClick={() => {
                setNewDate(toDateInput(addDays(info.dueDate, 7)));
                setRescheduling(true);
              }}
            >
              <Calendar size={18} /> Reschedule
            </button>
          </div>
        </div>
      )}

      <Section>
        <Group>
          {task.recurring ? (
            <>
              <Row title="Last done" value={lastDoneKnown(task) ? formatDate(task.lastDoneAt) : 'Not recorded yet'} />
              <Row title={info.status === 'overdue' ? 'Was due' : 'Due'} sub={item?.car && task.byMiles ? `At ${aboutMiles(item.car, toDateInput(info.dueDate))}` : undefined} value={formatDate(info.dueDate)} />
              {task.nextDue && <Row title="Moved" sub="Snoozed or rescheduled. The usual rhythm returns after you mark it done." value={formatDate(task.nextDue)} wrap />}
            </>
          ) : (
            <Row title={task.status === 'done' ? 'Finished' : 'Do by'} value={formatDate(task.status === 'done' ? task.lastDoneAt : info.dueDate)} />
          )}
          {task.recurring && <Row title="Repeats" value={repeatText(task)} />}
          {task.cost != null && <Row title={task.recurring ? 'Cost each time' : 'Estimated cost'} value={formatCurrency(task.cost)} />}
          {yearly > 0 && <Row title="Per year" value={formatCurrency(Math.round(yearly))} />}
          <Row title="Priority" value={PRIORITY_LABEL[taskPriority(task)].replace(' priority', '')} />
          <Row title="Category" value={`${CATEGORY_META[taskCategory(task)].label}${task.seasonal ? ' · Seasonal' : ''}`} />
          {room && <Row title="Room" value={room.name} to={`/property/rooms/${room.id}`} />}
          {item && <Row title="For" value={item.name} to={`/property/items/${item.id}`} />}
        </Group>
      </Section>

      {task.notes && (
        <Section title="Notes">
          <div className="group note-card">
            {task.notes}
          </div>
        </Section>
      )}

      <Section title="Service history" aside={history.length ? <Link to="/records/service-history">All</Link> : undefined}>
        {history.length === 0 ? (
          <div className="group">
            <EmptyState inline title="Not done in Homebase yet" body="Each time you mark it done, the date, cost and note are kept here." />
          </div>
        ) : (
          <Group>
            {history.map((event) => (
              <Row
                key={event.id}
                title={`Done ${formatDate(event.date)}`}
                sub={[event.provider, event.notes, event.previousDoneAt ? `${Math.max(0, Math.round((new Date(event.date).getTime() - new Date(event.previousDoneAt).getTime()) / 86_400_000))} days after the last time` : null].filter(Boolean).join(' · ') || undefined}
                value={event.cost != null ? formatCurrency(event.cost) : undefined}
              />
            ))}
          </Group>
        )}
      </Section>

      <div className="button-stack">
        {task.status === 'open' && (
          <>
            <button type="button" className="button is-quiet" onClick={exportCalendar}>
              Add to my calendar (.ics file)
            </button>
            <p className="section-foot">The calendar entry won’t move when you mark it done.</p>
            <Link className="button is-quiet" to="/settings/calendar">
              How to add it to your calendar ›
            </Link>
          </>
        )}
        <button type="button" className="button is-danger-quiet" onClick={() => setDeleting(true)}>
          Delete task
        </button>
      </div>

      {editing && (
        <TaskForm
          initial={task}
          onClose={() => setEditing(false)}
          onSave={async (next) => {
            await store.put('tasks', next);
            setEditing(false);
            toast('Saved');
          }}
        />
      )}
      {completing && (
        <CompleteSheet
          task={task}
          car={item?.car}
          onClose={() => setCompleting(false)}
          onConfirm={async (input) => {
            setCompleting(false);
            await complete(task, input);
          }}
        />
      )}
      {rescheduling && (
        <Sheet
          title="Reschedule"
          onClose={() => setRescheduling(false)}
          leading={<SheetCancel />}
          trailing={
            <button
              type="button"
              className="sheet-action is-strong"
              onClick={async () => {
                if (!newDate) return;
                try {
                  const { undo } = await rescheduleTask(store, task, newDate);
                  setRescheduling(false);
                  toast(`Moved to ${formatDate(newDate)}`, { action: { label: 'Undo', run: () => undoMove(undo) } });
                } catch {
                  toast('That wasn’t saved. Try again.', { tone: 'error' });
                }
              }}
            >
              Save
            </button>
          }
        >
          <div className="form-group">
            <TextField label="New due date" type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} hint={task.recurring ? `After this, it repeats ${repeatText(task).toLowerCase()} from the day you mark it done.` : undefined} />
          </div>
        </Sheet>
      )}
      {deleting && (
        <Confirm
          title="Delete this task?"
          message="Its service history stays in Records."
          confirmLabel="Delete"
          destructive
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            const { undo } = await removeTask(store, task);
            setDeleting(false);
            navigate('/tasks', { replace: true });
            toast(`${task.name} deleted`, { action: { label: 'Undo', run: () => void undo() } });
          }}
        />
      )}
    </Page>
  );
}
