import { Suspense, useMemo } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useData, useNow } from '../data/DataProvider';
import { TermsGate } from '../features/legal/agreement';
import { useCloud } from '../cloud/cloudContext';
import { syncStuck } from '../cloud/copy';
import { endingWithin } from '../features/records/coverage';
import { useDeviceNotice } from '../features/settings/useDeviceNotice';
import { getTaskInfo } from '../features/tasks/taskMath';
import { AREAS, type Area } from './areas';
import { AssistantLauncher } from './AssistantLauncher';
import { BrandLink } from './BrandLink';
import { PageLoading } from './PageLoading';
import { QuickAdd } from './QuickAdd';
import { TabBar } from './TabBar';

export interface Badge {
  count: number;
  tone: 'overdue' | 'soon';
  label: string;
}

/** Overdue tasks on Tasks, as a number. A quiet dot on Records for warranties ending soon, and on Settings for what this device needs. */
function useBadges(notices: number): Partial<Record<Area['id'], Badge>> {
  const { tasks, records, systems, items } = useData();
  const now = useNow();
  return useMemo(() => {
    const overdue = tasks.filter((t) => t.status === 'open' && getTaskInfo(t, now).status === 'overdue').length;
    const ending = endingWithin({ records, systems, items }, now).length;
    return {
      ...(overdue ? { tasks: { count: overdue, tone: 'overdue', label: `${overdue} overdue` } } : {}),
      ...(ending ? { records: { count: ending, tone: 'soon', label: `${ending} ending soon` } } : {}),
      ...(notices ? { settings: { count: notices, tone: 'soon', label: `${notices} to look at` } } : {}),
    };
  }, [tasks, records, systems, items, now, notices]);
}

/**
 * The frame around every screen. Phones: a bottom tab bar. Tablets (768px+): a slim icon rail.
 * Desktops (1100px+): the full sidebar. Settings sits apart at the bottom of both.
 */
export function AppShell() {
  const notice = useDeviceNotice();
  const cloud = useCloud();
  const badges = useBadges(Number(notice !== null) + Number(cloud !== null && syncStuck(cloud.status)));
  const { pathname } = useLocation();
  const main = AREAS.filter((a) => a.id !== 'settings');
  const settings = AREAS.find((a) => a.id === 'settings')!;

  const link = ({ id, label, path, icon: Icon }: Area) => {
    const badge = badges[id];
    return (
      <NavLink key={id} to={path} className={({ isActive }) => `side-link ${isActive ? 'is-active' : ''}`} aria-label={badge ? `${label}, ${badge.label}` : undefined}>
        <span className="side-icon">
          <Icon size={20} />
          {badge && <span className={`side-dot is-${badge.tone}`} aria-hidden="true" />}
        </span>
        <span className="side-label">{label}</span>
        {badge?.tone === 'overdue' && (
          <span className="side-count" aria-hidden="true">
            {badge.count}
          </span>
        )}
      </NavLink>
    );
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <nav className="sidebar" aria-label="Main">
        <BrandLink />
        <div className="side-add">
          <QuickAdd />
        </div>
        <div className="side-links">{main.map(link)}</div>
        <div className="side-spacer" />
        <div className="side-foot">{link(settings)}</div>
      </nav>

      <main className="main" id="main" tabIndex={-1}>
        <Suspense fallback={<PageLoading />}>
          <Outlet context={notice} />
        </Suspense>
      </main>

      <AssistantLauncher />
      <TermsGate />

      {/* Phones: the add control sits in the thumb zone, above the tab bar, on the three pages that hold lists only. On pages inside them it covered values and Save buttons, and each list there has its own way to add. */}
      {['/tasks', '/property', '/records'].includes(pathname) && (
        <div className="add-fab">
          <QuickAdd variant="fab" />
        </div>
      )}

      <TabBar badges={badges} />
    </div>
  );
}
