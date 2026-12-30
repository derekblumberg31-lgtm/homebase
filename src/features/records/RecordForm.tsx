import { useEffect, useRef, useState } from 'react';
import { useCloudState } from '../../cloud/cloudContext';
import { CLOUD_COPY } from '../../cloud/copy';
import { useData, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import type { HomeRecord, RecordKind } from '../../data/types';
import { formatDate, isRealDate, MONEY_ERROR, parseCurrency, toDateInput } from '../../lib/dates';
import { formatBytes, photoForStorage, shouldShrink } from '../../lib/images';
import { Chips, FormGroup, SelectField, TextArea, TextField } from '../../ui/controls';
import { Group, Row, Section } from '../../ui/layout';
import { Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { yearsAfter } from './coverage';
import { EXPIRING_KINDS, RECORD_KIND_LABEL } from './labels';

const MAX_FILE = 15 * 1024 * 1024;
const COVER_YEARS = [1, 2, 3, 5, 10];

const TITLE_EXAMPLE: Partial<Record<RecordKind, string>> = {
  warranty: 'Dishwasher warranty',
  receipt: 'Furnace filters, Home Depot',
  invoice: 'Furnace service invoice',
  manual: 'Bosch dishwasher manual',
  permit: 'Deck building permit',
  inspection: 'Home inspection report',
  insurance: 'Homeowners insurance policy',
  contractor: 'Rivera Plumbing',
  note: 'Wi-Fi and alarm codes',
};

/** Which fields each kind of record needs. */
const SHOWS = {
  item: ['warranty', 'receipt', 'invoice', 'manual', 'insurance', 'other'] as RecordKind[],
  money: ['warranty', 'receipt', 'invoice', 'permit', 'inspection', 'insurance', 'other'] as RecordKind[],
  contact: ['contractor', 'insurance', 'warranty'] as RecordKind[],
};

/** Add or edit a record: warranty, receipt, manual, permit… with an end date and files. */
export function RecordForm({ record, draft, onClose, onSaved }: { record?: HomeRecord; draft?: { kind?: RecordKind; itemId?: string; systemId?: string; title?: string; notes?: string; vendor?: string }; onClose: () => void; onSaved: (r: HomeRecord) => void }) {
  const { items, systems } = useData();
  const store = useStore();
  const cloudState = useCloudState();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<RecordKind>(record?.kind ?? draft?.kind ?? 'warranty');
  const [title, setTitle] = useState(record?.title ?? draft?.title ?? '');
  // Undefined until it's touched, so a start date that was filled in can still be cleared.
  const [date, setDate] = useState<string | undefined>(record ? record.date ?? '' : undefined);
  const [expiresAt, setExpiresAt] = useState(record?.expiresAt ?? '');
  const [amount, setAmount] = useState(record?.amount != null ? String(record.amount) : '');
  const [vendor, setVendor] = useState(record?.vendor ?? draft?.vendor ?? '');
  // What it's for: an item ("i:<id>") or a home system ("s:<id>").
  const initialFor = record?.systemId ?? draft?.systemId ? `s:${record?.systemId ?? draft?.systemId}` : record?.itemId ?? draft?.itemId ? `i:${record?.itemId ?? draft?.itemId}` : '';
  const [forId, setForId] = useState(initialFor);
  const thing = forId.startsWith('s:') ? systems.find((s) => `s:${s.id}` === forId) : items.find((i) => `i:${i.id}` === forId);
  const boughtOn = thing && ('installDate' in thing ? thing.installDate : 'purchaseDate' in thing ? thing.purchaseDate : undefined);
  const [notes, setNotes] = useState(record?.notes ?? draft?.notes ?? '');
  const [phone, setPhone] = useState(record?.phone ?? '');
  const [email, setEmail] = useState(record?.email ?? '');
  const [existingNames, setExistingNames] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<{ id: string; name: string; size: number }[]>([]);
  const [existing, setExisting] = useState<string[]>(record?.fileIds ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const belongings = items.filter((i) => i.kind !== 'key');

  useEffect(() => {
    let live = true;
    void Promise.all((record?.fileIds ?? []).map((id) => store.getFile(id))).then((list) => {
      if (live) setExistingNames(Object.fromEntries(list.filter(Boolean).map((f) => [f!.id, f!.name])));
    });
    return () => {
      live = false;
    };
  }, [record, store]);

  async function attach(list: FileList | null) {
    if (!list) return;
    for (const file of [...list]) {
      // Big photos are checked again after they are made smaller; anything else is refused up front.
      if (file.size > MAX_FILE && !shouldShrink(file)) {
        toast(`${file.name} is over 15 MB. Try a smaller scan or photo.`, { tone: 'error' });
        continue;
      }
      try {
        const ready = await photoForStorage(file);
        if (ready.size > MAX_FILE) {
          toast(`${file.name} is over 15 MB. Try a smaller scan or photo.`, { tone: 'error' });
          continue;
        }
        const stored = await store.saveFile(ready);
        setFiles((f) => [...f, { id: stored.id, name: stored.name, size: stored.size }]);
      } catch {
        toast(`${file.name} couldn’t be saved. The device may be out of space.`, { tone: 'error' });
      }
    }
  }

  const photoReceipt = kind === 'receipt' && existing.length + files.length > 0;
  // Something that can name the record when the name is left empty.
  const autoName = photoReceipt ? `Receipt, ${vendor.trim() || formatDate(toDateInput())}` : thing && SHOWS.item.includes(kind) ? `${thing.name} ${RECORD_KIND_LABEL[kind].toLowerCase()}` : '';
  // A new warranty usually starts when the thing was bought or installed.
  const start = date ?? (kind === 'warranty' ? boughtOn ?? '' : '');

  async function save() {
    const next: Record<string, string> = {};
    const price = parseCurrency(amount);
    const name = title.trim() || autoName;
    if (!name) next.title = `Give it a name, like ${TITLE_EXAMPLE[kind] ?? 'Dishwasher warranty'}.`;
    if (start && !isRealDate(start)) next.date = 'Pick a real date.';
    if (expiresAt && !isRealDate(expiresAt)) next.expiresAt = 'Pick a real date.';
    else if (start && expiresAt && expiresAt < start) next.expiresAt = 'This is before it starts.';
    if (price === null) next.amount = MONEY_ERROR;
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'That doesn’t look like an email address.';
    setErrors(next);
    if (price === null || Object.keys(next).length) return;
    setSaving(true);
    const now = new Date().toISOString();
    const row: HomeRecord = {
      id: record?.id ?? uid(),
      kind,
      title: name,
      date: start || undefined,
      expiresAt: expiresAt || undefined,
      amount: price,
      vendor: vendor.trim() || undefined,
      phone: SHOWS.contact.includes(kind) ? phone.trim() || undefined : undefined,
      email: SHOWS.contact.includes(kind) ? email.trim() || undefined : undefined,
      itemId: SHOWS.item.includes(kind) && forId.startsWith('i:') ? forId.slice(2) : undefined,
      systemId: SHOWS.item.includes(kind) && forId.startsWith('s:') ? forId.slice(2) : undefined,
      notes: notes.trim() || undefined,
      fileIds: [...existing, ...files.map((f) => f.id)],
      createdAt: record?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await store.put('records', row);
      if (!record) await store.log('record-added', `Added ${RECORD_KIND_LABEL[kind].toLowerCase()}: ${row.title}`, `/records/${row.id}`);
      // Only after the save, which could still fail and leave the record pointing at a deleted file. One that can't be deleted now is just unused.
      for (const removed of (record?.fileIds ?? []).filter((id) => !existing.includes(id))) await store.removeFile(removed).catch(() => {});
      onSaved(row);
    } catch {
      toast('That wasn’t saved. The device may be out of space.', { tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function cancel() {
    // Files picked for a record that was never saved shouldn't linger.
    for (const f of files) await store.removeFile(f.id);
    onClose();
  }

  const filesSection = (
    <Section title="Files" foot={cloudState === 'signed-in' ? CLOUD_COPY.recordFilesFoot : 'Photos and PDFs are stored on this device and included in backups. Large photos are made smaller to keep backups quick.'}>
      {(existing.length > 0 || files.length > 0) && (
        <Group>
          {existing.map((id, i) => (
            <Row key={id} title={existingNames[id] ?? `File ${i + 1}`} value="Remove" label={`Remove ${existingNames[id] ?? `file ${i + 1}`}`} onClick={() => setExisting((e) => e.filter((x) => x !== id))} />
          ))}
          {files.map((f) => (
            <Row
              key={f.id}
              title={f.name}
              sub={formatBytes(f.size)}
              value="Remove"
              label={`Remove ${f.name}`}
              onClick={async () => {
                await store.removeFile(f.id);
                setFiles((list) => list.filter((x) => x.id !== f.id));
              }}
            />
          ))}
        </Group>
      )}
      <div className="button-stack">
        <button type="button" className="button is-secondary is-block" onClick={() => fileInput.current?.click()}>
          Attach a photo or PDF
        </button>
      </div>
      <input ref={fileInput} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { void attach(e.target.files); e.target.value = ''; }} />
    </Section>
  );

  return (
    <Sheet
      title={record ? `Edit ${RECORD_KIND_LABEL[kind].toLowerCase()}` : `Add ${/^[aeiou]/i.test(RECORD_KIND_LABEL[kind]) ? 'an' : 'a'} ${RECORD_KIND_LABEL[kind].toLowerCase()}`}
      onClose={cancel}
      leading={<SheetCancel />}
      trailing={<button type="button" className="sheet-action is-strong" onClick={save} disabled={saving}>Save</button>}
    >
      {/* A receipt is usually a photo first, details later. */}
      {kind === 'receipt' && <div className="receipt-first">{filesSection}</div>}
      <FormGroup>
        <SelectField label="Kind" value={kind} onChange={(e) => setKind(e.target.value as RecordKind)}>
          {(Object.keys(RECORD_KIND_LABEL) as RecordKind[]).map((k) => (
            <option key={k} value={k}>
              {RECORD_KIND_LABEL[k]}
            </option>
          ))}
        </SelectField>
        <TextField label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={autoName || (TITLE_EXAMPLE[kind] ?? 'Closing documents')} error={errors.title} hint={autoName && !title.trim() ? 'Leave this empty and Homebase names it for you.' : undefined} />
        {(belongings.length > 0 || systems.length > 0) && SHOWS.item.includes(kind) && (
          <SelectField label="What it’s for" optional value={forId} onChange={(e) => setForId(e.target.value)} hint="Linked records show on that system or item, and Homie can find them.">
            <option value="">Nothing in particular</option>
            {systems.length > 0 && (
              <optgroup label="Home systems">
                {systems.map((s) => (
                  <option key={s.id} value={`s:${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            )}
            {belongings.length > 0 && (
              <optgroup label="Home Inventory">
                {belongings.map((i) => (
                  <option key={i.id} value={`i:${i.id}`}>
                    {i.name}
                  </option>
                ))}
              </optgroup>
            )}
          </SelectField>
        )}
      </FormGroup>

      {kind === 'note' ? (
        <Section>
          <FormGroup>
            <TextArea label="What to remember" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Alarm code is with the spare key. Water shutoff is behind the laundry panel." rows={5} />
          </FormGroup>
        </Section>
      ) : (
        <Section title="Details">
          <FormGroup>
            {kind !== 'contractor' && <TextField label={kind === 'warranty' ? 'Starts' : 'Date'} optional type="date" value={start} onChange={(e) => setDate(e.target.value)} error={errors.date} hint={start && date === undefined ? `From when the ${thing!.name.toLowerCase()} was ${'installDate' in thing! ? 'installed' : 'bought'}.` : undefined} />}
            {kind === 'warranty' && isRealDate(start) && (
              <div className="field">
                <span className="field-label" aria-hidden="true">
                  Lasts
                </span>
                <Chips
                  label="Lasts"
                  value={COVER_YEARS.find((years) => yearsAfter(start, years) === expiresAt)}
                  onChange={(years) => setExpiresAt(yearsAfter(start, years))}
                  options={COVER_YEARS.map((years) => ({ value: years, label: years === 1 ? '1 year' : `${years} years` }))}
                />
              </div>
            )}
            {(EXPIRING_KINDS.includes(kind) || expiresAt) && (
              <TextField label="Ends" optional type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} error={errors.expiresAt} hint="Homebase reminds you 60 days before." />
            )}
            <TextField
              label={kind === 'contractor' ? 'Trade' : 'From'}
              optional
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder={kind === 'contractor' ? 'Plumber, electrician, HVAC' : 'Store, company or contractor'}
            />
            {SHOWS.contact.includes(kind) && (
              <>
                <TextField label={kind === 'contractor' ? 'Phone' : 'Phone for claims'} optional type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <TextField label={kind === 'contractor' ? 'Email' : 'Email for claims'} optional type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
              </>
            )}
            {SHOWS.money.includes(kind) && <TextField label="Amount" optional inputMode="decimal" prefix="$" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />}
            <TextArea
              label="Notes"
              optional
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={kind === 'contractor' ? 'What they did, quotes, license number' : kind === 'manual' ? 'Model number, filter size, reset steps' : 'Policy or contract number, what it covers'}
            />
          </FormGroup>
        </Section>
      )}

      {kind !== 'receipt' && filesSection}
    </Sheet>
  );
}
