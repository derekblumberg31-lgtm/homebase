import { useState } from 'react';
import type { CarDetails, Task } from '../../data/types';
import { formatCurrency, isRealDate, MONEY_ERROR, parseCurrency, toDateInput } from '../../lib/dates';
import { FormGroup, TextArea, TextField } from '../../ui/controls';
import { Sheet, SheetCancel } from '../../ui/overlays';
import { aboutMiles, parseMiles, readingProblem } from '../cars/miles';
import type { CompletionInput } from './actions';

/** Confirm a completion with its date, who did it and a note; it's kept in Service history. */
export function CompleteSheet({ task, car, onClose, onConfirm }: { task: Task; car?: CarDetails; onClose: () => void; onConfirm: (input: CompletionInput) => void }) {
  const [date, setDate] = useState(toDateInput());
  const [provider, setProvider] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [miles, setMiles] = useState('');
  const [errors, setErrors] = useState<{ date?: string; cost?: string; miles?: string }>({});

  function confirm() {
    const price = parseCurrency(cost);
    const dated = isRealDate(date) && date <= toDateInput();
    const reading = car && miles.trim() ? parseMiles(miles) : undefined;
    const found = {
      date: dated ? undefined : 'Pick today or a day in the past.',
      miles: car && dated && reading !== undefined ? readingProblem(car.readings, reading, date) ?? undefined : undefined,
      cost: price === null ? MONEY_ERROR : undefined,
    };
    setErrors(found);
    if (found.date || found.miles || price === null) return;
    onConfirm({ date, provider: provider.trim() || undefined, notes, cost: price, miles: reading });
  }

  return (
    <Sheet
      title="Mark done"
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={confirm}>
          Done
        </button>
      }
    >
      <p className="muted">{task.recurring ? 'The countdown starts again from this date.' : 'This closes the task and keeps it in Service history.'}</p>
      <div className="section">
        <FormGroup>
          <TextField label="Done on" type="date" value={date} max={toDateInput()} onChange={(e) => setDate(e.target.value)} error={errors.date} />
          {car && (
            <TextField label="Miles on the car then" optional inputMode="numeric" suffix="miles" value={miles} onChange={(e) => setMiles(e.target.value)} error={errors.miles} hint={isRealDate(date) ? `Probably ${aboutMiles(car, date)}. The real number makes the next dates more exact.` : undefined} />
          )}
          <TextField label="Done by" optional value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Me, or a company" />
          <TextField
            label="Cost"
            optional
            inputMode="decimal"
            prefix="$"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            error={errors.cost}
            hint={task.cost != null ? `Planned: ${formatCurrency(task.cost)}. Leave empty if you don’t know what it cost.` : undefined}
          />
          <TextArea label="Note" optional value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Part used, anything to remember" />
        </FormGroup>
      </div>
    </Sheet>
  );
}
