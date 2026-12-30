import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import { Page } from '../../ui/layout';
import { ActivityFeed, MaintenanceTimeline, SeasonalSection } from './HomeSections';
import { StarterChecklist } from './HealthCheck';
import { healthPageSummary, starterCheckFor } from './starter';
import { currentSeason, seasonalTipsFor, timelineFor } from './insights';

const back = { to: '/property', label: 'Property' };

/** Home Health Check: the starter safety checklist, then the record steps. */
export function HomeHealthPage() {
  const data = useData();
  const starter = useMemo(() => starterCheckFor(data), [data]);
  return (
    <Page title="Home Health Check" subtitle={healthPageSummary(starter)} back={back}>
      <StarterChecklist />
    </Page>
  );
}

export function HomeSeasonPage() {
  const data = useData();
  const now = useNow();
  const { tips, snoozed } = useMemo(() => seasonalTipsFor(data, now), [data, now]);
  const season = currentSeason(now);
  return (
    <Page title="This season" subtitle={`Jobs worth doing this ${season}. Plan one and it joins your tasks.`} back={back}>
      {tips.length === 0 && snoozed === 0 ? (
        <p className="page-note">You’ve planned, done or hidden everything for this {season}. New suggestions arrive with the next season.</p>
      ) : (
        <SeasonalSection tips={tips} snoozed={snoozed} />
      )}
    </Page>
  );
}

export function HomeComingUpPage() {
  const data = useData();
  const now = useNow();
  const months = useMemo(() => timelineFor(data, now), [data, now]);
  return (
    <Page title="Coming up" subtitle="Tasks and warranty end dates over the next three months." back={back} actions={<Link className="button is-quiet" to="/tasks?view=calendar">Calendar</Link>}>
      <MaintenanceTimeline months={months} />
    </Page>
  );
}

export function HomeActivityPage() {
  const { serviceEvents } = useData();
  const now = useNow();
  return (
    <Page
      title="Activity"
      subtitle="What’s been done and added around the home."
      back={back}
      actions={serviceEvents.length > 0 ? <Link className="button is-quiet" to="/records/service-history">Service history</Link> : undefined}
    >
      <ActivityFeed now={now} />
    </Page>
  );
}
