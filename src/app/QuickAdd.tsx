import { useNavigate } from 'react-router-dom';
import { CircleCheck, FileText, Key, NotePad, Plus, Receipt, RefreshCw, Wrench } from '../ui/Icons';
import { Menu } from '../ui/menu';

/**
 * One menu for adding anything. Each choice opens the same form or screen its area uses, by link,
 * so there's a single way to create each kind of thing. Homie's answers name these choices
 * (features/assistant/phrases.ts), so a new name here is a new name there.
 */
export function QuickAdd({ variant = 'sidebar' }: { variant?: 'sidebar' | 'fab' }) {
  const navigate = useNavigate();
  return (
    <Menu
      label="Add to Homebase"
      align={variant === 'sidebar' ? 'start' : 'end'}
      placement={variant === 'fab' ? 'above' : 'below'}
      triggerClassName={variant === 'sidebar' ? 'button quick-add' : 'add-fab-button'}
      trigger={
        <>
          <Plus size={variant === 'sidebar' ? 18 : 24} />
          {variant === 'sidebar' && <span>Add</span>}
        </>
      }
      items={[
        { id: 'task', label: 'One-off task', hint: 'A repair, or anything to do once', icon: Wrench, onSelect: () => navigate('/tasks?new=1&kind=repair') },
        { id: 'reminder', label: 'Repeating task', hint: 'Filters, gutters, yearly service', icon: RefreshCw, onSelect: () => navigate('/tasks?new=1&kind=maintenance') },
        { id: 'log', label: 'Log something done', hint: 'Already finished, for service history', icon: CircleCheck, onSelect: () => navigate('/records/service-history?log=1') },
        { id: 'record', label: 'Warranty or document', hint: 'Manuals, insurance, contractors', icon: FileText, onSelect: () => navigate('/records?new=warranty') },
        { id: 'receipt', label: 'Receipt', hint: 'What you paid, with a photo or PDF', icon: Receipt, onSelect: () => navigate('/records?new=receipt') },
        { id: 'note', label: 'Household note', hint: 'Alarm codes, where things are', icon: NotePad, onSelect: () => navigate('/records?new=note') },
        { id: 'key', label: 'Scan a key', hint: 'Find out which key it is', icon: Key, onSelect: () => navigate('/property/identify-key') },
      ]}
    />
  );
}
