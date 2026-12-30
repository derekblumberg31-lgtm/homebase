import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { formatCurrency, formatDate, formatDateShort, startOfDay, toDateInput } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { useCloseLink } from '../../lib/useCloseLink';
import { TextField } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Confirm, Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { chooseStarter, toggleStarter, type StarterPicks } from '../home/firstJobs';
import { JobPicks } from '../home/StarterJobs';
import { ThingPapers } from '../property/ThingPapers';
import { ThingCover } from '../records/CoverParts';
import { TaskRow } from '../tasks/components';
import { compareUrgency, withInfo } from '../tasks/taskMath';
import { useTaskActions } from '../tasks/useTaskActions';
import { addUpkeep, removeCar, saveCar } from './actions';
import { CAR_JOB_GROUPS, repeatOf, type CarJob } from './carJobs';
import { CarForm, FUEL_LABEL } from './CarForm';
import { aboutMiles, aboutPace, firstCarDue, lastReading, milesOn, parseMiles, readingProblem, repeatText, roughDate, withReading } from './miles';
import { carTask, upkeepFor, type Car } from './upkeep';

const TYPICAL = 'Typical for most cars. Your owner’s manual has the exact numbers for yours.';
/** How many of the often-missed jobs the page itself shows; the rest are in the list behind it. */
const SHOWN = 4;

/** One car: its likely mileage, what's due, and what people usually forget. ItemPage shows it for a car. */
export function CarPage({ item }: { item: Car }) {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const { complete } = useTaskActions();
  const [params, setParams] = useSearchParams();
  const closeLink = useCloseLink();
  // A new car opens on its jobs, and a claim that lacks the VIN opens on the form.
  const linked = params.get('upkeep') ? 'upkeep' : params.get('edit') ? 'edit' : null;
  const [open, setOpen] = useState<'upkeep' | 'edit' | 'miles' | 'remove' | null>(linked);
  const [picked, setPicked] = useState<string>();

  const { car } = item;
  const last = lastReading(car);
  const today = toDateInput(new Date(now));
  const jobs = upkeepFor(item, data.tasks);
  const missed = jobs.filter((job) => job.group === 'missed').slice(0, SHOWN);
  const tasks = withInfo(data.tasks.filter((t) => t.itemId === item.id && t.status === 'open'), now).sort(compareUrgency);
  const history = data.serviceEvents.filter((e) => e.itemId === item.id).sort((a, b) => b.date.localeCompare(a.date));

  function close() {
    setOpen(null);
    setPicked(undefined);
    // Back to the claim that asked for the VIN, but a car just added stays on its own page.
    if (linked === 'edit') closeLink();
    else if (linked) setParams({}, { replace: true });
  }
  const undoable = (undo: () => Promise<unknown>) => ({
    action: { label: 'Undo', run: () => void undo().catch(() => toast('That wasn’t undone. Try again.', { tone: 'error' })) },
  });
  const pick = (key?: string) => {
    setPicked(key);
    setOpen('upkeep');
  };

  return (
    <Page
      title={item.name}
      subtitle={[FUEL_LABEL[car.fuel], car.awd && 'all-wheel drive'].filter(Boolean).join(', ')}
      back={{ to: '/property/cars', label: 'Cars' }}
      actions={<button type="button" className="button is-quiet" onClick={() => setOpen('edit')}>Edit</button>}
    >
      <div className="detail-hero">
        <p className="countdown is-large is-odometer">
          <span className="countdown-number">{(Math.round(milesOn(car, today) / 100) * 100).toLocaleString('en-US')}</span>
          <span className="countdown-unit">miles</span>
        </p>
        <p className="detail-hero-sub">
          {last.at === today ? 'Read today.' : `An estimate: it read ${last.miles.toLocaleString('en-US')} on ${formatDateShort(last.at, now)}, and is driven ${aboutPace(car)}.`}
        </p>
        <button type="button" className="button is-secondary" onClick={() => setOpen('miles')}>
          Update mileage
        </button>
      </div>

      <Section title="Upkeep" aside={tasks.length > 0 ? <Link to={`/tasks?new=1&kind=maintenance&itemId=${item.id}`}>Add</Link> : undefined}>
        <Group>
          {tasks.length === 0 && (
            <EmptyState
              inline
              title="Nothing on its list yet"
              body="Choose the jobs you want to be reminded of. The dates come from how much you drive."
              action={{ label: 'Choose its jobs', onClick: () => pick() }}
            />
          )}
          {tasks.map(({ task, info }) => (
            // Every job here is this car's, so its name isn't repeated under each one.
            <TaskRow key={task.id} task={{ ...task, location: '' }} info={info} now={now} onDone={() => complete(task)} />
          ))}
        </Group>
      </Section>

      {missed.length > 0 && (
        <Section title="Often missed" foot={TYPICAL}>
          <Group>
            {missed.map((job) => (
              <Row key={job.key} title={job.name} sub={job.why} wrap chevron onClick={() => pick(job.key)} />
            ))}
            <Row title="All the jobs for this car" value={jobs.length} tone="action" onClick={() => pick()} />
          </Group>
        </Section>
      )}
      {missed.length === 0 && jobs.length > 0 && tasks.length > 0 && (
        <Section>
          <Group>
            <Row title="More jobs for this car" value={jobs.length} tone="action" onClick={() => pick()} />
          </Group>
        </Section>
      )}

      <ThingCover itemId={item.id} />

      <ThingPapers itemId={item.id} empty="Keep the registration, insurance card and repair receipts here." />

      {history.length > 0 && (
        <Section title="Done" aside={history.length > 5 ? <Link to="/records/service-history">All</Link> : undefined}>
          <Group>
            {history.slice(0, 5).map((event) => (
              <Row key={event.id} title={event.title} sub={[formatDate(event.date), event.provider, event.notes].filter(Boolean).join(' · ')} value={event.cost != null ? formatCurrency(event.cost) : undefined} wrap />
            ))}
          </Group>
        </Section>
      )}

      <Section title="Details">
        <Group>
          <Row title="VIN" value={item.serial ?? 'Not added'} />
          <Row title="Purchased" value={item.purchaseDate ? formatDate(item.purchaseDate) : 'Not added'} />
          {item.notes && <Row title="Notes" sub={item.notes} wrap />}
        </Group>
      </Section>

      <div className="button-stack">
        <Link className="button is-secondary is-block" to="/assistant">
          Ask Homie about this car
        </Link>
        <a className="button is-quiet" href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">
          Look up recalls at nhtsa.gov
        </a>
        <button type="button" className="button is-danger-quiet" onClick={() => setOpen('remove')}>
          Remove car
        </button>
      </div>

      {open === 'upkeep' && <UpkeepSheet item={item} jobs={jobs} start={picked} now={now} onClose={close} />}
      {open === 'miles' && <MileageSheet item={item} today={today} onClose={close} />}
      {open === 'edit' && (
        <CarForm
          item={item}
          onClose={close}
          onSave={async (next) => {
            const { undo } = await saveCar(store, next);
            close();
            toast('Saved', undoable(undo));
          }}
        />
      )}
      {open === 'remove' && (
        <Confirm
          title={`Remove ${item.name}?`}
          message={`${tasks.length ? `Its ${plural(tasks.length, 'job')} ${tasks.length === 1 ? 'goes' : 'go'} too. ` : ''}Its paperwork and service history stay in Records.`}
          confirmLabel="Remove"
          destructive
          onCancel={close}
          onConfirm={async () => {
            const { undo } = await removeCar(store, item);
            navigate('/property/cars', { replace: true });
            toast(`${item.name} removed`, undoable(undo));
          }}
        />
      )}
    </Page>
  );
}

/** Everything this car could need, to tick. A job tapped on the page comes already ticked. */
function UpkeepSheet({ item, jobs, start, now, onClose }: { item: Car; jobs: CarJob[]; start?: string; now: number; onClose: () => void }) {
  const store = useStore();
  const toast = useToast();
  const saver = useSave();
  const [picks, setPicks] = useState<StarterPicks>(start ? { [start]: 'not-sure' } : {});
  const count = Object.keys(picks).length;

  useEffect(() => {
    if (start) document.querySelector('.starter-row[aria-checked="true"]')?.scrollIntoView({ block: 'center' });
  }, [start]);

  function add() {
    if (!count) return;
    void saver.run(async () => {
      const { undo } = await addUpkeep(store, jobs.filter((job) => job.key in picks).map((job) => carTask(item, job, picks[job.key], Date.now())));
      onClose();
      toast(`${plural(count, 'job')} added`, { action: { label: 'Undo', run: () => void undo().catch(() => toast('That wasn’t undone. Try again.', { tone: 'error' })) } });
    });
  }

  function about(job: CarJob, choice?: StarterPicks[string]) {
    const every = repeatText(repeatOf(job));
    if (!choice) return `${every}. ${job.why}`;
    return `${every}. First due ${formatDateShort(firstCarDue(item.car, job, roughDate(item.car, choice, now), startOfDay(now)), now)}.`;
  }

  return (
    <Sheet
      title="Choose its jobs"
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={add} disabled={!count} aria-busy={saver.saving || undefined}>
          {count ? `Add ${count}` : 'Add'}
        </button>
      }
    >
      <SaveFailed show={saver.failed} />
      <p className="muted">{TYPICAL}</p>
      {CAR_JOB_GROUPS.map(({ id, title }) => {
        const group = jobs.filter((job) => job.group === id);
        return (
          group.length > 0 && (
            <Section key={id} title={title}>
              <JobPicks jobs={group} picks={picks} about={about} onToggle={(key) => setPicks((p) => toggleStarter(p, key))} onChoose={(key, choice) => setPicks((p) => chooseStarter(p, key, choice))} />
            </Section>
          )
        );
      })}
    </Sheet>
  );
}

function MileageSheet({ item, today, onClose }: { item: Car; today: string; onClose: () => void }) {
  const store = useStore();
  const toast = useToast();
  const saver = useSave();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  function save() {
    const miles = parseMiles(typed);
    const problem = readingProblem(item.car.readings, miles, today);
    setError(problem ?? '');
    if (problem) return;
    void saver.run(async () => {
      const { moved, undo } = await saveCar(store, { ...item, car: withReading(item.car, miles, today), updatedAt: new Date().toISOString() });
      onClose();
      toast(moved ? `Mileage saved, and ${plural(moved, 'date')} moved` : 'Mileage saved', { action: { label: 'Undo', run: () => void undo().catch(() => toast('That wasn’t undone. Try again.', { tone: 'error' })) } });
    });
  }

  return (
    <Sheet
      title="Update mileage"
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={save} aria-busy={saver.saving || undefined}>
          Save
        </button>
      }
    >
      <SaveFailed show={saver.failed} />
      <div className="form-group">
        <TextField label="Miles on it now" inputMode="numeric" suffix="miles" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} error={error} hint={`Probably ${aboutMiles(item.car, today)}. The dates of its jobs move to match.`} autoFocus />
      </div>
    </Sheet>
  );
}
