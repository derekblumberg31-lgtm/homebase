import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../data/DataProvider';
import type { Task } from '../../data/types';
import { addDays, parseDateInput, toDateInput } from '../../lib/dates';
import { ArrowLeft, ArrowRight, Check } from '../../ui/Icons';
import { Group, Row, Section } from '../../ui/layout';
import { TaskRow } from './components';
import { jobsByDay, monthGrid, type CalendarDay } from './month';
import { getTaskInfo } from './taskMath';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const longDay = (date: string) => parseDateInput(date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

function describe(day: CalendarDay | undefined): string {
  if (!day) return 'nothing planned';
  const planned = day.due.length + day.repeats.length;
  return [planned && count(planned, 'job'), day.done.length && `${day.done.length} done`].filter(Boolean).join(', ');
}

/** A month at a time: what is due, what repeats, and what got done. */
export function CalendarView({ now, onDone, onAdd }: { now: number; onDone: (task: Task) => Promise<boolean>; onAdd: (date: string) => void }) {
  const { tasks, serviceEvents } = useData();
  const today = toDateInput(new Date(now));
  const [picked, setPicked] = useState(today);
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  // The month on screen is always the picked day's month.
  const shown = parseDateInput(picked);
  const year = shown.getFullYear();
  const month = shown.getMonth();
  const cells = useMemo(() => monthGrid(year, month), [year, month]);
  const days = useMemo(() => jobsByDay(tasks, serviceEvents, cells[0], cells[cells.length - 1], today), [tasks, serviceEvents, cells, today]);
  const day = days.get(picked);

  function turn(by: number) {
    const first = new Date(year, month + by, 1);
    const current = parseDateInput(today);
    setPicked(first.getFullYear() === current.getFullYear() && first.getMonth() === current.getMonth() ? today : toDateInput(first));
  }

  function onKeyDown(event: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!by) return;
    event.preventDefault();
    const next = toDateInput(addDays(shown, by));
    moveFocus.current = true;
    setPicked(next);
  }

  // After the update, because the day may be in a month that was not drawn yet.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-date="${picked}"]`)?.focus();
  }, [picked]);

  return (
    <>
      <div className="section month-view">
        <div className="month-head">
          <h2 aria-live="polite">{shown.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          {picked !== today && (
            <button type="button" className="button is-quiet" onClick={() => setPicked(today)}>
              Today
            </button>
          )}
          <button type="button" className="round-button" aria-label="Previous month" onClick={() => turn(-1)}>
            <ArrowLeft size={18} />
          </button>
          <button type="button" className="round-button" aria-label="Next month" onClick={() => turn(1)}>
            <ArrowRight size={18} />
          </button>
        </div>
        <div className="month-grid is-names" aria-hidden="true">
          {WEEKDAYS.map((name) => (
            <span key={name}>{name.slice(0, 3)}</span>
          ))}
        </div>
        <div className="month-grid" ref={grid} role="group" aria-label="Days" onKeyDown={onKeyDown}>
          {cells.map((date) => {
            const has = days.get(date);
            const outside = parseDateInput(date).getMonth() !== month;
            return (
              <button
                key={date}
                type="button"
                data-date={date}
                className={`month-day ${outside ? 'is-outside' : ''}`}
                aria-pressed={date === picked}
                aria-current={date === today ? 'date' : undefined}
                aria-label={`${longDay(date)}, ${describe(has)}`}
                tabIndex={date === picked ? 0 : -1}
                onClick={() => setPicked(date)}
              >
                <span className="month-number">{Number(date.slice(8))}</span>
                <span className="month-marks">
                  {has && has.due.length > 0 && <i className={date < today ? 'is-overdue' : 'is-due'} />}
                  {has && has.repeats.length > 0 && <i className="is-repeat" />}
                  {has && has.done.length > 0 && <i className="is-done" />}
                </span>
              </button>
            );
          })}
        </div>
        <p className="month-key">
          <span><i className="is-due" /> Due</span>
          <span><i className="is-overdue" /> Overdue</span>
          <span><i className="is-repeat" /> Repeats</span>
          <span><i className="is-done" /> Done</span>
        </p>
      </div>

      <Section title={picked === today ? 'Today' : longDay(picked)}>
        {day ? (
          <Group>
            {day.due.map((task) => (
              <TaskRow key={task.id} task={task} info={getTaskInfo(task, now)} now={now} onDone={() => onDone(task)} />
            ))}
            {day.repeats.map((task) => (
              <Row key={`repeat-${task.id}`} title={task.name} sub="Repeats, if the runs before it are done on time" to={`/tasks/${task.id}`} />
            ))}
            {day.done.map((event) => (
              <Row key={event.id} lead={<Check size={18} />} title={event.title} sub="Done" to={event.taskId && tasks.some((t) => t.id === event.taskId) ? `/tasks/${event.taskId}` : '/records/service-history'} />
            ))}
          </Group>
        ) : (
          <p className="section-foot">Nothing planned.</p>
        )}
        {picked >= today && (
          <button type="button" className="button is-secondary is-block month-add" onClick={() => onAdd(picked)}>
            Add a job for {picked === today ? 'today' : parseDateInput(picked).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}
          </button>
        )}
      </Section>
      <div className="section">
        <Link className="button is-quiet" to="/settings/calendar">
          Use my phone’s or Google calendar
        </Link>
      </div>
    </>
  );
}
