import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useData, useNow } from '../data/DataProvider';
import { recommendationsFor } from '../features/home/insights';
import { getTaskInfo } from '../features/tasks/taskMath';
import { MessageCircle } from '../ui/Icons';
import { lazyPage } from './lazyPage';

const AssistantPanel = lazyPage(() => import('./AssistantPanel'), 'AssistantPanel');

const SEEN_KEY = 'homebase:launcher-seen';
const PANEL_EXIT_MS = 150;

/** What the launcher would bring up first, if anything: overdue work, then seasonal suggestions. */
function useSuggestion() {
  const data = useData();
  const now = useNow();
  return useMemo(() => {
    const overdue = data.tasks.filter((t) => t.status === 'open' && getTaskInfo(t, now).status === 'overdue');
    if (overdue.length) {
      return {
        key: `overdue:${overdue.map((t) => t.id).sort().join(',')}`,
        nudge: { text: overdue.length === 1 ? `${overdue[0].name} is overdue.` : `${overdue.length} jobs are overdue.`, href: overdue.length === 1 ? `/tasks/${overdue[0].id}` : '/tasks', label: overdue.length === 1 ? 'Open it' : 'See them' },
      };
    }
    const tips = recommendationsFor(data, now);
    if (tips.length) {
      return { key: `tips:${tips.map((t) => t.id).join(',')}`, nudge: { text: `${tips.length} seasonal ${tips.length === 1 ? 'job is' : 'jobs are'} worth doing now.`, href: '/property/season', label: 'See them' } };
    }
    return null;
  }, [data, now]);
}

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Ask Homie: a docked launcher in the bottom-right corner on tablet and desktop. The main column
 * keeps a lane clear for it, so it never sits over content. It moves only when there's a new
 * suggestion, and only once. On phones the Homie tab does this job.
 */
export function AssistantLauncher() {
  const { pathname } = useLocation();
  const suggestion = useSuggestion();
  const [panel, setPanel] = useState<'open' | 'leaving' | null>(null);
  const leaveTimer = useRef<number | undefined>(undefined);
  const open = panel === 'open';
  const [seen, setSeen] = useState(readSeen);
  const fresh = Boolean(suggestion && suggestion.key !== seen);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  /** It shrinks back into the button it grew from, then goes. */
  function closePanel() {
    window.clearTimeout(leaveTimer.current);
    setPanel('leaving');
    leaveTimer.current = window.setTimeout(() => setPanel(null), PANEL_EXIT_MS);
  }

  function openPanel() {
    window.clearTimeout(leaveTimer.current);
    setPanel('open');
    if (suggestion) {
      setSeen(suggestion.key);
      try {
        localStorage.setItem(SEEN_KEY, suggestion.key);
      } catch {
        // Not remembering is fine: the dot shows again next time.
      }
    }
  }

  if (pathname.startsWith('/assistant')) return null;

  return (
    <>
      <div className="launcher-dock">
        <button
          type="button"
          className={`launcher ${fresh ? 'has-news' : ''}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => (open ? closePanel() : openPanel())}
        >
          <MessageCircle size={22} />
          {fresh && <span className="launcher-dot" aria-hidden="true" />}
          <span className="visually-hidden">Ask Homie{fresh ? ', 1 new suggestion' : ''}</span>
        </button>
        {/* The button already says this to a screen reader. */}
        <span className="launcher-tip" aria-hidden="true">
          Ask Homie{fresh ? ' · new suggestion' : ''}
        </span>
      </div>
      {panel && (
        <Suspense fallback={null}>
          <AssistantPanel nudge={suggestion?.nudge} leaving={panel === 'leaving'} onClose={closePanel} />
        </Suspense>
      )}
    </>
  );
}
