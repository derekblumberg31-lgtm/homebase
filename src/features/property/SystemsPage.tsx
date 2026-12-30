import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import type { HomeSystem, SystemKind } from '../../data/types';
import { formatCurrency, formatDate, isRealDate, toDateInput } from '../../lib/dates';
import { compressPhoto } from '../../lib/images';
import { plural } from '../../lib/plural';
import { useCloseLink } from '../../lib/useCloseLink';
import { FormGroup, SelectField, TextArea, TextField } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { Confirm, Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { ThingCover } from '../records/CoverParts';
import { RECORD_KIND_LABEL } from '../records/labels';
import { TaskRow } from '../tasks/components';
import { withInfo } from '../tasks/taskMath';
import { useTaskActions } from '../tasks/useTaskActions';
import { SYSTEM_LABEL, SYSTEM_LIFESPAN, systemAgeDetail } from './labels';
import { LabelScanButton } from './LabelScan';

const MAX_PHOTOS = 6;

export function systemAge(system: HomeSystem, now = Date.now()): number | undefined {
  const year = system.installYear ?? (system.installDate ? Number(system.installDate.slice(0, 4)) : undefined);
  return year ? new Date(now).getFullYear() - year : undefined;
}

function ageText(system: HomeSystem): string | undefined {
  const age = systemAge(system);
  if (age === undefined) return undefined;
  const life = SYSTEM_LIFESPAN[system.kind];
  if (life && age >= life) return systemAgeDetail(age, life);
  return age <= 0 ? 'Installed this year' : `${plural(age, 'year')} old`;
}

/** The big systems that keep the home running, with their age for lifespan reminders. */
export function SystemsPage() {
  const { systems } = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const closeLink = useCloseLink();
  const asked = useSearchParams()[0].get('new');
  const linked = asked && asked in SYSTEM_LABEL ? (asked as SystemKind) : null;
  const [adding, setAdding] = useState<SystemKind | null>(linked);
  // A link followed from Homie's panel while this page is already open opens the form too.
  useEffect(() => {
    if (linked) setAdding(linked);
  }, [linked]);

  function close() {
    setAdding(null);
    if (linked) closeLink();
  }

  return (
    <Page
      title="Home Systems"
      back={{ to: '/property', label: 'Property' }}
      actions={<button type="button" className="button is-quiet" onClick={() => setAdding('water-heater')}>Add system</button>}
    >
      <Section>
        {systems.length === 0 ? (
          <EmptyState
            title="No systems yet"
            body="Start with the water heater, heating and cooling. With an install date, Homebase can tell you when one is getting old."
            action={{ label: 'Add the water heater', onClick: () => setAdding('water-heater') }}
            secondary={{ label: 'Add heating or cooling', onClick: () => setAdding('heating') }}
          />
        ) : (
          <Group>
            {[...systems].sort((a, b) => a.name.localeCompare(b.name)).map((system) => (
              <Row key={system.id} title={system.name} sub={[SYSTEM_LABEL[system.kind].toLowerCase() === system.name.trim().toLowerCase() ? null : SYSTEM_LABEL[system.kind], system.brand, ageText(system)].filter(Boolean).join(' · ')} to={`/property/systems/${system.id}`} />
            ))}
          </Group>
        )}
      </Section>

      {adding && (
        <SystemSheet
          draftKind={adding}
          onClose={close}
          onSave={async (system) => {
            await store.put('systems', system);
            // Activity is optional: the system is already saved.
            await store.log('item-added', `Added ${system.name}`, `/property/systems/${system.id}`).catch(() => undefined);
            close();
            toast(`${system.name} saved`, { action: { label: 'Open', run: () => navigate(`/property/systems/${system.id}`) } });
          }}
        />
      )}
    </Page>
  );
}

/** Kinds with no rating label to read a model or serial number from. */
const NO_LABEL = new Set<SystemKind>(['roof', 'windows', 'plumbing']);

/** One system: everything about it, its paperwork, upkeep and who services it. */
export function SystemPage() {
  const { systemId } = useParams();
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const { complete } = useTaskActions();
  const closeLink = useCloseLink();
  // A claim links straight to the form when the serial number or install date is missing.
  const linked = useSearchParams()[0].get('edit') === '1';
  const [editing, setEditing] = useState(linked);
  const [deleting, setDeleting] = useState(false);
  const system = data.systems.find((s) => s.id === systemId);
  const back = { to: '/property/systems', label: 'Home Systems' };

  if (!system) {
    return (
      <Page title="System" back={back}>
        <div className="section">
          <EmptyState primary title="This system isn’t here" body="It may have been removed." action={{ label: 'Back to Home Systems', to: '/property/systems' }} />
        </div>
      </Page>
    );
  }

  const room = data.rooms.find((r) => r.id === system.roomId);
  const contractor = data.records.find((r) => r.id === system.contractorId);
  const records = data.records.filter((r) => r.systemId === system.id && r.kind !== 'warranty' && r.kind !== 'insurance');
  const tasks = withInfo(data.tasks.filter((t) => t.systemId === system.id && t.status === 'open'), now);
  const history = data.serviceEvents.filter((e) => e.systemId === system.id).sort((a, b) => b.date.localeCompare(a.date));
  const age = systemAge(system, now);
  const life = SYSTEM_LIFESPAN[system.kind];
  const where = room?.name ?? system.location;
  const installed = system.installDate ? formatDate(system.installDate) : system.installYear ? String(system.installYear) : undefined;
  const worn = age !== undefined && life !== undefined && age >= life;
  const missing = [
    ...(NO_LABEL.has(system.kind) ? [] : [!system.brand && 'brand', !system.model && 'model number', !system.serial && 'serial number']),
    !installed && 'install date',
  ]
    .filter(Boolean)
    .join(', ');
  const addManual = `/records?new=manual&systemId=${system.id}`;
  const addTask = `/tasks?new=1&systemId=${system.id}&name=${encodeURIComponent(`Service the ${system.name.toLowerCase()}`)}`;

  function closeForm() {
    setEditing(false);
    if (linked) closeLink();
  }

  return (
    <Page
      title={system.name}
      subtitle={SYSTEM_LABEL[system.kind].toLowerCase() === system.name.trim().toLowerCase() ? undefined : SYSTEM_LABEL[system.kind]}
      back={back}
      actions={<button type="button" className="button is-quiet" onClick={() => setEditing(true)}>Edit</button>}
    >
      {worn && (
        <div className="section">
          <p className="callout is-warn">
            <b>{age} years old.</b> These usually last about {life} years. Get it inspected and start budgeting for a replacement before it fails.
          </p>
        </div>
      )}

      {system.photos && system.photos.length > 0 && (
        <Section>
          <div className="photo-grid">
            {system.photos.map((src, i) => (
              <img key={i} src={src} alt={`${system.name}, photo ${i + 1}`} />
            ))}
          </div>
        </Section>
      )}

      <ThingCover systemId={system.id} />

      <Section
        title="Details"
        foot={age !== undefined && life ? 'Lifespans are typical figures, not an inspection of your equipment. A licensed technician can tell you its real condition.' : undefined}
      >
        <Group>
          {system.brand && <Row title="Brand" value={system.brand} />}
          {system.model && <Row title="Model number" value={system.model} />}
          {system.serial && <Row title="Serial number" value={system.serial} />}
          {where && <Row title="Location" value={where} to={room ? `/property/rooms/${room.id}` : undefined} />}
          {installed && (
            <Row
              title="Installed"
              value={installed}
              // Past its usual life, the note at the top already says how old it is.
              sub={worn ? undefined : [age && age > 0 ? `${plural(age, 'year')} old` : null, life ? `Usually lasts about ${life} years` : null].filter(Boolean).join(' · ')}
              wrap
            />
          )}
          {contractor && <Row title="Contractor" value={contractor.title} to={`/records/${contractor.id}`} />}
          {missing && <Row title="Add missing details" sub={missing.replace(/^./, (first) => first.toUpperCase())} wrap chevron onClick={() => setEditing(true)} />}
        </Group>
      </Section>

      {system.notes && (
        <Section title="Notes">
          <div className="group note-card">{system.notes}</div>
        </Section>
      )}

      <Section title="Manuals and receipts" aside={records.length > 0 ? <Link to={addManual}>Add</Link> : undefined}>
        <Group>
          {records.map((r) => (
            <Row key={r.id} title={r.title} sub={RECORD_KIND_LABEL[r.kind]} to={`/records/${r.id}`} />
          ))}
          {records.length === 0 && <Row title="Add a manual or receipt" sub="Homie finds them when something breaks" to={addManual} />}
        </Group>
      </Section>

      <Section title="Upkeep and service history" aside={tasks.length > 0 || history.length > 0 ? <Link to={addTask}>Add task</Link> : undefined}>
        <Group>
          {tasks.map(({ task, info }) => (
            <TaskRow key={task.id} task={task} info={info} onDone={() => complete(task)} />
          ))}
          {history.slice(0, 8).map((e) => (
            <Row key={e.id} title={e.title} sub={[`Done ${formatDate(e.date)}`, e.provider, e.notes].filter(Boolean).join(' · ')} value={e.cost != null ? formatCurrency(e.cost) : undefined} wrap />
          ))}
          {tasks.length === 0 && history.length === 0 && <Row title="Add an upkeep task" sub="Each time you mark it done, it’s kept here" to={addTask} />}
        </Group>
      </Section>

      <div className="button-stack">
        <Link className="button is-secondary is-block" to={`/assistant?q=${encodeURIComponent(`Problem with my ${system.name.toLowerCase()}`)}`}>
          Ask Homie about a problem
        </Link>
        <button type="button" className="button is-danger-quiet" onClick={() => setDeleting(true)}>
          Remove system
        </button>
      </div>

      {editing && (
        <SystemSheet
          system={system}
          onClose={closeForm}
          onSave={async (next) => {
            await store.put('systems', next);
            closeForm();
            toast('Saved');
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={`Remove ${system.name}?`}
          message="Its paperwork and service history stay in Records."
          confirmLabel="Remove"
          destructive
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            await store.remove('systems', system.id);
            navigate('/property/systems', { replace: true });
            toast(`${system.name} removed`, { action: { label: 'Undo', run: () => void store.put('systems', system) } });
          }}
        />
      )}
    </Page>
  );
}

const KIND_HINT: Partial<Record<SystemKind, string>> = {
  'water-heater': 'Look for the label on the side of the tank.',
  heating: 'The label is usually inside the furnace door.',
  cooling: 'The label is on the side of the outdoor unit.',
  electrical: 'The panel door often lists the brand and amperage.',
};

/** Add or edit a home system with everything a technician or a warranty claim asks for. */
export function SystemSheet({ system, draftKind, onClose, onSave }: { system?: HomeSystem; draftKind?: SystemKind; onClose: () => void; onSave: (s: HomeSystem) => void | Promise<void> }) {
  const { rooms, records } = useData();
  const toast = useToast();
  const saver = useSave();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<SystemKind>(system?.kind ?? draftKind ?? 'water-heater');
  const [name, setName] = useState(system?.name ?? '');
  const [brand, setBrand] = useState(system?.brand ?? '');
  const [model, setModel] = useState(system?.model ?? '');
  const [serial, setSerial] = useState(system?.serial ?? '');
  const [installYear, setInstallYear] = useState(system?.installYear ? String(system.installYear) : '');
  const [installDate, setInstallDate] = useState(system?.installDate ?? '');
  const [warrantyExpires, setWarrantyExpires] = useState(system?.warrantyExpires ?? '');
  // Its room may have been removed since; then it's in no room, and where it is can be typed in.
  const [roomId, setRoomId] = useState(rooms.find((r) => r.id === system?.roomId)?.id ?? '');
  const [location, setLocation] = useState(system?.location ?? '');
  const [contractorId, setContractorId] = useState(system?.contractorId ?? '');
  const [notes, setNotes] = useState(system?.notes ?? '');
  const [photos, setPhotos] = useState<string[]>(system?.photos ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const life = SYSTEM_LIFESPAN[kind];
  const contractors = records.filter((r) => r.kind === 'contractor');

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = MAX_PHOTOS - photos.length;
    try {
      const next = await Promise.all([...files].slice(0, room).map((f) => compressPhoto(f)));
      setPhotos((p) => [...p, ...next]);
    } catch {
      toast('That photo couldn’t be read. Try a JPEG or PNG.', { tone: 'error' });
    }
  }

  function save() {
    const next: Record<string, string> = {};
    let year = installYear.trim() ? Number(installYear) : undefined;
    if (year !== undefined && !(Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear())) next.installYear = 'Use a four-digit year, like 2016.';
    if (installDate && !isRealDate(installDate)) next.installDate = 'Pick a real date.';
    if (warrantyExpires && !isRealDate(warrantyExpires)) next.warrantyExpires = 'Pick a real date.';
    setErrors(next);
    if (Object.keys(next).length) return;
    if (year === undefined && installDate) year = Number(installDate.slice(0, 4));
    const now = new Date().toISOString();
    const saved: HomeSystem = {
      id: system?.id ?? uid(),
      kind,
      name: name.trim() || SYSTEM_LABEL[kind],
      brand: brand.trim() || undefined,
      model: model.trim() || undefined,
      serial: serial.trim() || undefined,
      installYear: year,
      installDate: installDate || undefined,
      warrantyExpires: warrantyExpires || undefined,
      roomId: roomId || undefined,
      location: roomId ? undefined : location.trim() || undefined,
      contractorId: contractorId || undefined,
      photos: photos.length ? photos : undefined,
      replaceCost: system?.replaceCost,
      notes: notes.trim() || undefined,
      createdAt: system?.createdAt ?? now,
      updatedAt: now,
    };
    void saver.run(() => Promise.resolve(onSave(saved)));
  }

  return (
    <Sheet
      title={system ? 'Edit system' : 'Add a system'}
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={<button type="button" className="sheet-action is-strong" onClick={save} aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>Save</button>}
    >
      <SaveFailed show={saver.failed} />
      <FormGroup>
        <SelectField label="Kind" value={kind} onChange={(e) => setKind(e.target.value as SystemKind)} hint={life ? `Usually lasts about ${life} years.` : undefined}>
          {(Object.keys(SYSTEM_LABEL) as SystemKind[]).map((k) => (
            <option key={k} value={k}>
              {SYSTEM_LABEL[k]}
            </option>
          ))}
        </SelectField>
        <TextField label="Name" optional value={name} onChange={(e) => setName(e.target.value)} placeholder={SYSTEM_LABEL[kind]} />
        {rooms.length > 0 && (
          <SelectField label="Room" optional value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">Not in a room</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </SelectField>
        )}
        {!roomId && <TextField label="Where is it?" optional value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Garage, back corner" />}
      </FormGroup>

      <Section title="From the label" foot={KIND_HINT[kind] ?? 'The brand, model and serial number are usually on a sticker on the unit.'}>
        <div className="stack-16">
          <LabelScanButton
            current={{ brand, model, serial }}
            canKeepPhoto={photos.length < MAX_PHOTOS}
            onApply={(v, photo) => {
              setBrand(v.brand);
              setModel(v.model);
              setSerial(v.serial);
              if (photo) setPhotos((p) => (p.length < MAX_PHOTOS ? [...p, photo] : p));
            }}
          />
          <FormGroup>
            <TextField label="Brand" optional value={brand} onChange={(e) => setBrand(e.target.value)} />
            <TextField label="Model number" optional value={model} onChange={(e) => setModel(e.target.value)} />
            <TextField label="Serial number" optional value={serial} onChange={(e) => setSerial(e.target.value)} />
          </FormGroup>
        </div>
      </Section>

      <Section title="Dates and coverage">
        <FormGroup>
          <TextField label="Install year" optional inputMode="numeric" value={installYear} onChange={(e) => setInstallYear(e.target.value)} error={errors.installYear} hint="A year is enough for lifespan reminders." />
          <TextField label="Install or purchase date" optional type="date" max={toDateInput()} value={installDate} onChange={(e) => setInstallDate(e.target.value)} error={errors.installDate} />
          <TextField label="Warranty ends" optional type="date" value={warrantyExpires} onChange={(e) => setWarrantyExpires(e.target.value)} error={errors.warrantyExpires} hint="Homebase reminds you 60 days before." />
          {contractors.length > 0 ? (
            <SelectField label="Contractor" optional value={contractorId} onChange={(e) => setContractorId(e.target.value)}>
              <option value="">None</option>
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                  {c.vendor ? ` (${c.vendor})` : ''}
                </option>
              ))}
            </SelectField>
          ) : null}
          <TextArea label="Notes" optional value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Filter size, fuel type, quirks" />
        </FormGroup>
        {contractors.length === 0 && <p className="section-foot">Save a contractor in Records to link who services it.</p>}
      </Section>

      <Section title="Photos" aside={`${photos.length} of ${MAX_PHOTOS}`}>
        {photos.length > 0 && (
          <div className="photo-grid">
            {photos.map((src, i) => (
              <button key={i} type="button" className="photo-thumb" onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`}>
                <img src={src} alt="" />
              </button>
            ))}
          </div>
        )}
        {photos.length < MAX_PHOTOS && (
          <div className="button-stack">
            <button type="button" className="button is-secondary is-block" onClick={() => fileInput.current?.click()}>
              Add a photo of the label
            </button>
          </div>
        )}
        {photos.length > 0 && <p className="section-foot">Tap a photo to remove it.</p>}
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
      </Section>
    </Sheet>
  );
}
