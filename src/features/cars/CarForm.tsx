import { useState } from 'react';
import { uid } from '../../data/ids';
import type { Fuel, Item } from '../../data/types';
import { formatDate, isRealDate, toDateInput } from '../../lib/dates';
import { Chips, FormGroup, Segmented, Switch, TextArea, TextField } from '../../ui/controls';
import { Section } from '../../ui/layout';
import { Sheet, SheetCancel } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { lastReading, measuredPace, parseMiles, readingProblem, withReading } from './miles';
import type { Car } from './upkeep';

export const FUEL_LABEL: Record<Fuel, string> = { gas: 'Gas', hybrid: 'Hybrid', electric: 'Electric', diesel: 'Diesel' };
const PACES = [6000, 12_000, 18_000, 25_000].map((value) => ({ value, label: value.toLocaleString('en-US') }));

/** Add or edit a car: the few things its upkeep depends on, then the numbers people have to look up. */
export function CarForm({ item, onClose, onSave }: { item?: Car; onClose: () => void; onSave: (car: Item) => Promise<unknown> }) {
  const last = item && lastReading(item.car);
  const [name, setName] = useState(item?.name ?? '');
  const [fuel, setFuel] = useState<Fuel>(item?.car.fuel ?? 'gas');
  const [awd, setAwd] = useState(item?.car.awd ?? false);
  const [miles, setMiles] = useState(last ? String(last.miles) : '');
  const [pace, setPace] = useState(item?.car.milesPerYear ?? 12_000);
  const [vin, setVin] = useState(item?.serial ?? '');
  const [bought, setBought] = useState(item?.purchaseDate ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saver = useSave();
  // Editing corrects the last reading; a new one goes in under Update mileage.
  const readOn = last?.at ?? toDateInput();
  const earlier = item?.car.readings.filter((r) => r.at !== readOn) ?? [];

  function save() {
    const next: Record<string, string> = {};
    const read = parseMiles(miles);
    const problem = readingProblem(earlier, read, readOn);
    if (!name.trim()) next.name = 'Say which car it is, like “2018 Honda CR-V”.';
    if (problem) next.miles = problem;
    if (bought && !isRealDate(bought)) next.bought = 'Pick a real date.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const now = new Date().toISOString();
    void saver.run(() =>
      onSave({
        photos: [],
        createdAt: now,
        ...item,
        id: item?.id ?? uid(),
        kind: 'vehicle',
        name: name.trim(),
        serial: vin.trim().toUpperCase() || undefined,
        purchaseDate: bought || undefined,
        notes: notes.trim() || undefined,
        car: withReading({ fuel, awd: awd || undefined, milesPerYear: pace, readings: earlier }, read, readOn),
        updatedAt: now,
      }),
    );
  }

  return (
    <Sheet
      title={item ? 'Edit car' : 'Add a car'}
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={save} aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>
          {item ? 'Save' : 'Add'}
        </button>
      }
    >
      <SaveFailed show={saver.failed} />
      <FormGroup>
        <TextField label="Year, make and model" value={name} onChange={(e) => setName(e.target.value)} placeholder="2018 Honda CR-V" error={errors.name} autoFocus={!item} autoComplete="off" />
        <TextField
          label={last ? `Miles on ${formatDate(last.at)}` : 'Miles on it now'}
          inputMode="numeric"
          suffix="miles"
          value={miles}
          onChange={(e) => setMiles(e.target.value)}
          error={errors.miles}
          hint={last ? 'The last reading. Change it here only if it was typed wrong.' : undefined}
        />
      </FormGroup>

      <Section title="What does it run on?">
        <Segmented<Fuel> label="What does it run on?" value={fuel} onChange={setFuel} options={(Object.keys(FUEL_LABEL) as Fuel[]).map((value) => ({ value, label: FUEL_LABEL[value] }))} />
        <div className="field is-switch">
          <span className="row-main">
            <span className="field-label">All-wheel or four-wheel drive</span>
          </span>
          <Switch checked={awd} onChange={setAwd} label="All-wheel or four-wheel drive" />
        </div>
      </Section>

      {(!item || measuredPace(item.car) === undefined) && (
        <Section title="Miles in a usual year" foot="A rough guess is fine. After two mileage readings Homebase goes by those.">
          <Chips<number> label="Miles in a usual year" single value={pace} onChange={setPace} options={PACES} />
        </Section>
      )}

      <Section title="Worth having on hand" foot="The VIN is on the driver’s side of the dashboard, seen through the windshield. A recall check asks for it.">
        <FormGroup>
          <TextField label="VIN" optional value={vin} onChange={(e) => setVin(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          <TextField label="Purchase date" optional type="date" max={toDateInput()} value={bought} onChange={(e) => setBought(e.target.value)} error={errors.bought} />
          <TextArea label="Notes" optional value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Tire size, oil type, plate number" />
        </FormGroup>
      </Section>
    </Sheet>
  );
}
