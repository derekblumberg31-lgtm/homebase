import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AREAS, type Area } from './areas';
import type { Badge } from './AppShell';
import { tabIndexAt, tabTapAction } from './scrollMemory';

const TABS = AREAS.filter((area) => area.inTabBar);
/** How far a finger moves before a tap becomes a slide. */
const SLIDE_START = 12;

/** The phone tab bar. Tap a tab, or press and slide along the bar and let go on one; sliding off the bar cancels. */
export function TabBar({ badges }: { badges: Partial<Record<Area['id'], Badge>> }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const bar = useRef<HTMLElement>(null);
  const startX = useRef<number | null>(null);
  const slid = useRef(false);
  const [target, setTarget] = useState<number | null>(null);

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    startX.current = event.clientX;
    slid.current = false;
  }
  function move(event: PointerEvent) {
    if (!event.isPrimary || startX.current === null || !bar.current) return;
    if (!slid.current) {
      if (Math.abs(event.clientX - startX.current) < SLIDE_START) return;
      slid.current = true;
      bar.current.setPointerCapture?.(event.pointerId);
    }
    setTarget(tabIndexAt(event.clientX, event.clientY, bar.current.getBoundingClientRect(), TABS.length));
  }
  function end(go: boolean) {
    const chosen = target === null ? undefined : TABS[target];
    startX.current = null;
    setTarget(null);
    if (go && slid.current && chosen && chosen.path !== pathname) navigate(chosen.path);
  }

  return (
    <nav
      ref={bar}
      className={`tab-bar ${target !== null ? 'is-sliding' : ''}`}
      aria-label="Main"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(event) => event.isPrimary && end(true)}
      onPointerCancel={(event) => event.isPrimary && end(false)}
      onClickCapture={(event: MouseEvent) => {
        // The click that follows a slide belongs to the slide.
        if (!slid.current) return;
        slid.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {TABS.map(({ id, label, path, icon: Icon }, index) => {
        const badge = badges[id];
        return (
          <NavLink
            key={id}
            to={path}
            draggable={false}
            className={({ isActive }) => `tab-item ${isActive ? 'is-active' : ''} ${target === index ? 'is-target' : ''}`}
            aria-label={badge ? `${label}, ${badge.label}` : undefined}
            onClick={(event) => {
              // The tab you are on: scroll its screen to the top. From deeper in it, the link goes to the tab's root.
              if (tabTapAction(pathname, path) !== 'scroll-top') return;
              event.preventDefault();
              const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
            }}
          >
            <span className="tab-icon">
              <Icon size={22} />
              {badge && (
                <span className={`tab-badge is-${badge.tone}`} aria-hidden="true">
                  {badge.count > 9 ? '9+' : badge.count}
                </span>
              )}
            </span>
            <span>{label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
