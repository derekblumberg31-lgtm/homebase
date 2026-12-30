import { DOORS, type Door } from '../../data/types';

const LABELS: Record<Door, string> = { blue: 'Blue', green: 'Green', plum: 'Plum', yellow: 'Yellow', black: 'Black' };

/** Five doors to choose from. The app and the house above the tasks take the color at once. */
export function DoorPicker({ value = 'blue', onChange }: { value?: Door; onChange: (door: Door) => void }) {
  return (
    <fieldset className="doors">
      <legend className="field-label is-standalone">Your front door</legend>
      <div className="door-row">
        {DOORS.map((door) => (
          <label key={door} className="door" data-door={door}>
            <input type="radio" name="door" className="visually-hidden" value={door} checked={value === door} onChange={() => onChange(door)} />
            <span className="door-leaf" aria-hidden="true" />
            {LABELS[door]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
