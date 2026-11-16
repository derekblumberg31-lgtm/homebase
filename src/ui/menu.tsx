import { useEffect, useId, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { IconProps } from './Icons';

export interface MenuItem {
  id: string;
  label: string;
  hint?: string;
  icon?: ComponentType<IconProps>;
  tone?: 'danger';
  onSelect: () => void;
}

const MENU_EXIT_MS = 150;

interface MenuProps {
  /** Accessible name of the trigger button. */
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  /** Opens upwards, for triggers near the bottom of the screen. */
  placement?: 'below' | 'above';
}

/**
 * A small popover menu: opens on click, Enter, Space or the down arrow; arrows move between items,
 * Escape closes and returns focus to the button, clicking elsewhere closes it.
 */
export function Menu({ label, trigger, triggerClassName = 'button is-quiet', items, align = 'end', placement = 'below' }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'above' | 'below'>(placement);
  // Room left on the chosen side, so a long menu on a short screen scrolls inside itself instead of running off the edge.
  const [room, setRoom] = useState<number | undefined>(undefined);
  // The menu fades out over 150ms before it unmounts, so it never just vanishes.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<number | undefined>(undefined);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) hide();
    }
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  function hide() {
    if (!open || leaving) return;
    setLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, MENU_EXIT_MS);
  }

  /** Opens on the side with room: upwards for rows near the bottom of the screen, downwards when there is no room above. Either way it is clamped to the space left. */
  function show() {
    const rect = button.current?.getBoundingClientRect();
    if (rect) {
      const needed = 64 + items.length * 52;
      const spaceAbove = rect.top;
      const spaceBelow = window.innerHeight - rect.bottom;
      const chosen =
        placement === 'above' ? (spaceAbove < needed && spaceBelow > spaceAbove ? 'below' : 'above') : spaceBelow < needed && spaceAbove > spaceBelow ? 'above' : 'below';
      setSide(chosen);
      // 6px gap to the button and 8px to the screen edge.
      setRoom(Math.max(120, Math.floor((chosen === 'above' ? spaceAbove : spaceBelow) - 14)));
    } else {
      setSide(placement);
      setRoom(undefined);
    }
    window.clearTimeout(leaveTimer.current);
    setLeaving(false);
    setOpen(true);
  }

  function close(refocus = true) {
    hide();
    if (refocus) button.current?.focus();
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const list = itemRefs.current.filter((el): el is HTMLButtonElement => Boolean(el));
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      list[list.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      close(false);
    }
  }

  return (
    <div className="menu-root" ref={root}>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? hide() : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            show();
          }
        }}
      >
        {trigger}
      </button>
      {open && (
        <div id={id} className={`menu is-${align} is-${side} ${leaving ? 'is-leaving' : ''}`} style={room === undefined ? undefined : ({ '--menu-room': `${room}px` } as CSSProperties)} role="menu" aria-label={label} onKeyDown={onMenuKey}>
          {items.map(({ id: itemId, label: itemLabel, hint, icon: Icon, tone, onSelect }, i) => (
            <button
              key={itemId}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              className={`menu-item ${tone === 'danger' ? 'is-danger' : ''}`}
              onClick={() => {
                // Focus goes back to the trigger first: this item unmounts, and a sheet that opens next gives focus back to whatever had it.
                button.current?.focus();
                close(false);
                onSelect();
              }}
            >
              {Icon && <Icon size={18} className="menu-icon" />}
              <span className="menu-text">
                <span>{itemLabel}</span>
                {hint && <span className="menu-hint">{hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
