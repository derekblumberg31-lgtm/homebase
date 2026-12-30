import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { project, rubberband, runSpring, velocityTracker, type SpringRun } from './physics';
import { pushToast, removeToast } from './toastQueue';

// Open dialogs, oldest first. Only the newest answers Escape and Tab, so a dialog over a sheet closes alone.
const openDialogs: symbol[] = [];

// Recent focus targets, newest last. A dialog whose form focuses its own field on mount has already moved focus by the time
// the hook runs, so "what had focus before" has to be remembered ahead of time.
const recentFocus: HTMLElement[] = [];
let trackingFocus = false;
function trackFocus() {
  if (trackingFocus || typeof document === 'undefined') return;
  trackingFocus = true;
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || recentFocus[recentFocus.length - 1] === target) return;
      recentFocus.push(target);
      if (recentFocus.length > 8) recentFocus.shift();
    },
    true,
  );
}
trackFocus();

/** Close on Escape, trap Tab inside, and give focus back to whatever opened the overlay. */
export function useDialogFocus(onClose: () => void, lockScroll = true) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const self = Symbol('dialog');
    openDialogs.push(self);
    const node = ref.current;
    const active = document.activeElement as HTMLElement | null;
    // If focus is already inside this dialog, the opener is the newest earlier target that is not part of it.
    const opener = node && active && node.contains(active) ? [...recentFocus].reverse().find((el) => el.isConnected && !node.contains(el)) ?? null : active;
    const first = node?.querySelector<HTMLElement>('[data-autofocus], [autofocus]') ?? node?.querySelector<HTMLElement>('input, select, textarea, button, a[href]');
    first?.focus();
    function onKey(event: KeyboardEvent) {
      if (openDialogs[openDialogs.length - 1] !== self) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const focusable = [...node.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute('disabled'),
      );
      if (focusable.length === 0) return;
      const firstEl = focusable[0];
      const lastEl = focusable[focusable.length - 1];
      // Focus that has left the dialog (onto the page behind it) comes back in.
      if (!node.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? lastEl : firstEl).focus();
      } else if (event.shiftKey && document.activeElement === firstEl) {
        event.preventDefault();
        lastEl.focus();
      } else if (!event.shiftKey && document.activeElement === lastEl) {
        event.preventDefault();
        firstEl.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    if (lockScroll) document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(self), 1);
      document.body.style.overflow = overflow;
      // Back to whatever opened this; when that is gone (a menu item that unmounted), to the page's main area, never to <body>.
      if (opener?.isConnected) opener.focus();
      else document.getElementById('main')?.focus();
    };
    // Runs once per open: the handler captured here closes this overlay.
  }, []);
  return ref;
}

/** The animated close of the sheet around a component, so a Cancel button leaves the way Escape and a drag do. */
const SheetDismissContext = createContext<(() => void) | null>(null);

/** Hands a title-bar button the sheet's animated dismiss. It calls the sheet's own onClose when the exit ends. */
export function SheetCancel({ children = 'Cancel' }: { children?: ReactNode }) {
  const dismiss = useContext(SheetDismissContext);
  return (
    <button type="button" className="sheet-action" onClick={() => dismiss?.()}>
      {children}
    </button>
  );
}

/** If the exit spring never reports done (a hidden tab pauses requestAnimationFrame), the sheet still closes after this long. */
const EXIT_FALLBACK_MS = 600;

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  footer?: ReactNode;
}

/** One spring for every sheet release: critically damped (no bounce), 0.3s, as in Apple's drawer. */
const SHEET_RESPONSE = 0.3;

/** Reads a duration token (like --dur-exit) from the CSS, so a timer and its transition share one number. */
function cssDurationMs(name: string, fallback: number): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  return raw.endsWith('ms') ? value : value * 1000;
}

/** Where an element is right now on the y axis, including a CSS animation in flight. */
function liveOffsetY(element: HTMLElement): number {
  const match = /^matrix\((.+)\)$/.exec(getComputedStyle(element).transform);
  if (!match) return 0;
  const parts = match[1].split(',').map(Number);
  return Number.isFinite(parts[5]) ? parts[5] : 0;
}

/** Controls that sit in the title bar keep their own taps; only the empty bar and the title start a drag. */
const OWN_TAPS = 'button, a, input, select, textarea, [role="button"]';

/** A bottom sheet on phones (drag down to dismiss) and a centred panel on larger screens. */
export function Sheet({ title, onClose, children, leading, trailing, footer }: SheetProps) {
  const titleId = useId();
  // Escape leaves the same way as a drag or a tap outside; the handler is read when it fires.
  const dismissRef = useRef<() => void>(onClose);
  const ref = useDialogFocus(() => dismissRef.current());
  const overlayRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  // The sheet's position is written straight to the element, never through state, so a frame costs no render.
  const offset = useRef(0);
  const spring = useRef<SpringRun | null>(null);
  const closing = useRef<'fade' | 'slide' | null>(null);
  const exitTimer = useRef<number | undefined>(undefined);
  const grab = useRef<{ startY: number; base: number } | null>(null);
  const tracker = useRef(velocityTracker());

  function place(y: number) {
    offset.current = y;
    const sheet = ref.current;
    if (sheet) sheet.style.transform = y === 0 ? '' : `translateY(${y}px)`;
    const overlay = overlayRef.current;
    if (overlay) overlay.style.opacity = y > 0 ? String(Math.max(0, 1 - y / Math.max(1, window.innerHeight))) : '';
  }

  function glideTo(target: number, velocity: number, done?: () => void) {
    spring.current?.stop();
    if (prefersReducedMotion()) {
      place(target);
      done?.();
      return;
    }
    spring.current = runSpring({ from: offset.current, to: target, velocity, response: SHEET_RESPONSE }, place, done);
  }

  /**
   * Leaves the way it arrived. A phone's sheet goes down, from wherever it is right now and at the speed it was let go. A
   * panel in the middle of a wide screen fades back down the 16px it rose, unless it was thrown.
   */
  function dismiss(velocity = 0) {
    const sheet = ref.current;
    if (closing.current || !sheet) return;
    const still = prefersReducedMotion();
    const inPlace = velocity === 0 && offset.current === 0 && window.matchMedia('(min-width: 768px)').matches;
    closing.current = still || inPlace ? 'fade' : 'slide';
    sheet.style.animation = 'none';
    if (closing.current === 'fade') {
      // The sheet and its backdrop go together, for exactly as long as the CSS says. Reduced motion: no travel at all.
      const ms = cssDurationMs('--dur-exit', 150);
      for (const node of [sheet, overlayRef.current]) {
        if (!node) continue;
        node.style.transition = `opacity ${ms}ms linear, transform ${ms}ms linear`;
        node.style.opacity = '0';
      }
      if (!still) sheet.style.transform = 'translateY(16px)';
      exitTimer.current = window.setTimeout(onClose, ms);
      return;
    }
    const target = offset.current + window.innerHeight - sheet.getBoundingClientRect().top;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(exitTimer.current);
      onClose();
    };
    exitTimer.current = window.setTimeout(finish, EXIT_FALLBACK_MS);
    glideTo(target, velocity, finish);
  }
  dismissRef.current = () => dismiss();
  const stableDismiss = useCallback(() => dismissRef.current(), []);

  useEffect(
    () => () => {
      spring.current?.stop();
      window.clearTimeout(exitTimer.current);
    },
    [],
  );

  // One finger at a time: a second one landing on the sheet neither moves it nor ends the drag.
  function down(event: PointerEvent<HTMLDivElement>) {
    const sheet = ref.current;
    if (!sheet || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if ((event.target as HTMLElement).closest(OWN_TAPS)) return;
    if (closing.current === 'fade') return;
    // A grab cancels the close in flight, including its fallback timer.
    window.clearTimeout(exitTimer.current);
    // Grabbing a sheet that is arriving or leaving: take its on-screen position, stop whatever was moving it, and carry on from there.
    const live = spring.current ? spring.current.state().x : liveOffsetY(sheet);
    spring.current?.stop();
    spring.current = null;
    closing.current = null;
    sheet.style.animation = 'none';
    place(live);
    grab.current = { startY: event.clientY, base: live };
    tracker.current.reset();
    tracker.current.add(live);
    setDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that has already ended cannot be captured; the drag still tracks.
    }
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !grab.current) return;
    const y = grab.current.base + (event.clientY - grab.current.startY);
    tracker.current.add(y);
    // Downwards tracks 1:1; upwards there's nowhere to go, so it resists.
    place(y >= 0 ? y : rubberband(y, 300));
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !grab.current) return;
    grab.current = null;
    setDragging(false);
    const velocity = tracker.current.velocity();
    const projected = offset.current + project(velocity, 0.99);
    if (projected > 160 && velocity >= -50) {
      dismiss(velocity);
      return;
    }
    glideTo(0, velocity);
  }
  const handle = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };

  return createPortal(
    <SheetDismissContext.Provider value={stableDismiss}>
    <div ref={overlayRef} className="overlay" onClick={() => dismiss()}>
      <div
        ref={ref}
        className={`sheet ${dragging ? 'is-dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grab" {...handle}>
          <span className="sheet-grabber" aria-hidden="true" />
        </div>
        <header className="sheet-bar" {...handle}>
          <div className="sheet-side">
            {leading ?? (
              <SheetCancel>Close</SheetCancel>
            )}
          </div>
          <h2 id={titleId} className="sheet-title">
            {title}
          </h2>
          <div className="sheet-side is-end">{trailing}</div>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
    </SheetDismissContext.Provider>,
    document.body,
  );
}

interface ConfirmProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  /** An optional third action, stacked above the confirm (for example "Save a backup first"). */
  extra?: { label: string; onClick: () => void; disabled?: boolean; busy?: boolean };
  /** When this becomes truthy, focus moves to the confirm button (after "Save a backup first" finishes). */
  focusConfirmWhen?: unknown;
  /** A status line under the message, announced politely. Only shown with `extra`. */
  status?: ReactNode;
  /** Disables the confirm while something else is in progress. */
  confirmDisabled?: boolean;
}

/** A native-style alert for anything that can't easily be undone. Cancel has focus by default. */
export function Confirm({ title, message, confirmLabel, onConfirm, onCancel, destructive = false, extra, status, confirmDisabled = false, focusConfirmWhen }: ConfirmProps) {
  const titleId = useId();
  const ref = useDialogFocus(onCancel);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusConfirmWhen && !confirmDisabled) confirmRef.current?.focus();
  }, [focusConfirmWhen, confirmDisabled]);
  const confirm = (
    <button ref={confirmRef} type="button" className={`${destructive ? 'is-destructive ' : ''}is-confirm`} onClick={onConfirm} disabled={confirmDisabled}>
      {confirmLabel}
    </button>
  );
  const cancel = (
    <button type="button" onClick={onCancel} autoFocus>
      Cancel
    </button>
  );
  return createPortal(
    <div className="alert-overlay" onClick={onCancel}>
      <div ref={ref} className="alert" role="alertdialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <div className="alert-content">
          <h2 id={titleId}>{title}</h2>
          <div className="alert-message">{message}</div>
          {extra && (
            <p className="alert-status" role="status">
              {status}
            </p>
          )}
        </div>
        {extra ? (
          <div className="alert-actions is-stacked">
            <button type="button" onClick={() => !extra.disabled && extra.onClick()} aria-disabled={extra.disabled || undefined} aria-busy={extra.busy || undefined}>
              {extra.label}
            </button>
            {confirm}
            {cancel}
          </div>
        ) : (
          <div className="alert-actions">
            {cancel}
            {confirm}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ---------- toasts ----------

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'error';
  action?: { label: string; run: () => void };
  /** Playing its exit; removed when that ends. */
  leaving?: boolean;
}

type ShowToast = (text: string, options?: { tone?: 'info' | 'error'; action?: { label: string; run: () => void } }) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** How long a toast takes to leave. Under reduced motion it leaves at once. */
export const TOAST_EXIT_MS = 150;

const prefersReducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

interface Announcement {
  id: number;
  text: string;
}

/**
 * The stack is a "Messages" landmark that is always in the page, with two live regions that are
 * always present too. Text added to a region that already exists is announced reliably; a live region
 * that arrives together with its text often is not. The toasts themselves stay plain, so nothing is read twice.
 */
export function ToastStack({
  toasts,
  polite,
  assertive,
  paused,
  setPaused,
  onDismiss,
  stackRef,
}: {
  toasts: ToastMessage[];
  polite: Announcement | null;
  assertive: Announcement | null;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  onDismiss: (id: number) => void;
  stackRef?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={stackRef}
      className="toast-stack"
      role="region"
      aria-label="Messages"
      onPointerEnter={(event) => event.pointerType === 'mouse' && setPaused(true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {polite && <p key={polite.id}>{polite.text}</p>}
      </div>
      <div className="visually-hidden" aria-live="assertive" aria-atomic="true">
        {assertive && <p key={assertive.id}>{assertive.text}</p>}
      </div>
      {toasts.map((toast) => (
        <ToastView key={toast.id} toast={toast} paused={paused} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [polite, setPolite] = useState<Announcement | null>(null);
  const [assertive, setAssertive] = useState<Announcement | null>(null);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);
  const stackRef = useRef<HTMLDivElement>(null);

  const show = useCallback<ShowToast>((text, options = {}) => {
    counter.current += 1;
    const toast: ToastMessage = { id: counter.current, text, tone: options.tone ?? 'info', action: options.action };
    setToasts((list) => pushToast(list, toast));
    // An Undo is part of what is announced, so a screen reader user knows there is one to reach.
    const spoken = { id: toast.id, text: toast.action ? `${text}. ${toast.action.label} button.` : text };
    if (toast.tone === 'error') setAssertive(spoken);
    else setPolite(spoken);
  }, []);

  const dismiss = useCallback((id: number) => {
    // A toast that had focus is leaving: hand focus to the page rather than dropping it on <body>.
    const stack = stackRef.current;
    if (stack?.contains(document.activeElement)) document.getElementById('main')?.focus();
    if (prefersReducedMotion()) {
      setToasts((list) => removeToast(list, id));
      return;
    }
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((list) => removeToast(list, id)), TOAST_EXIT_MS);
  }, []);

  // Nothing left to hover or focus, so nothing is paused.
  useEffect(() => {
    if (toasts.length === 0) setPaused(false);
  }, [toasts.length]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <ToastStack toasts={toasts} polite={polite} assertive={assertive} paused={paused} setPaused={setPaused} onDismiss={dismiss} stackRef={stackRef} />
    </ToastContext.Provider>
  );
}

/** One toast with its own timer: it pauses while the stack is hovered or focused, then restarts in full. */
function ToastView({ toast, paused, onDismiss }: { toast: ToastMessage; paused: boolean; onDismiss: (id: number) => void }) {
  const leaving = toast.leaving;
  useEffect(() => {
    if (paused || leaving) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.action || toast.tone === 'error' ? 6000 : 3200);
    return () => window.clearTimeout(timer);
  }, [paused, leaving, toast.id, toast.action, toast.tone, onDismiss]);

  return (
    <div className={`toast ${toast.action ? 'has-action' : ''} ${leaving ? 'is-leaving' : ''}`}>
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          tabIndex={leaving ? -1 : undefined}
          onClick={() => {
            toast.action?.run();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

export const useToast = () => useContext(ToastContext);
