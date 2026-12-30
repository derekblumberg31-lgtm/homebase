import { X } from '../../ui/Icons';
import type { TaskItem } from './taskMath';
import { OPEN_STATUSES, STATUS_LABEL, type OpenStatus } from './sort';

/** How the open jobs stand: one bar split by state. Each state under it is a button that shows only those jobs. */
export function StatusBar({ items, value, onChange }: { items: TaskItem[]; value: OpenStatus | null; onChange: (next: OpenStatus | null) => void }) {
  const states = OPEN_STATUSES.map((status) => ({ status, count: items.filter((item) => item.info.status === status).length }));
  return (
    <div className={`status-bar ${value ? 'is-filtered' : ''}`} role="group" aria-label="Show jobs by status">
      <div className="status-track" aria-hidden="true">
        {states.map(({ status, count }) => count > 0 && <i key={status} className={`is-${status} ${value === status ? 'is-on' : ''}`} style={{ flexGrow: count }} />)}
      </div>
      {states.map(({ status, count }) => (
        <button key={status} type="button" className={`status-part is-${status}`} aria-pressed={value === status} disabled={count === 0} onClick={() => onChange(value === status ? null : status)}>
          <b>{count}</b> {STATUS_LABEL[status]}
          {value === status && <X size={13} />}
        </button>
      ))}
    </div>
  );
}
