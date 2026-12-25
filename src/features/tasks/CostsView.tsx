import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { HomeSystem, Item, ServiceEvent, Task } from '../../data/types';
import { addDays, formatCurrency, toDateInput } from '../../lib/dates';
import { Segmented } from '../../ui/controls';
import { Group, Row, Section } from '../../ui/layout';
import { jobsByDay } from './month';
import { hasLoggedCosts, NOT_LINKED, spentBySystem, spentByYear } from './spent';
import { annualCost } from './taskMath';

const ALL = 'all';

/** What was actually spent: only costs entered in Service history, by year and by system. */
function SpentSection({ events, systems, items, tasks, now }: { events: ServiceEvent[]; systems: HomeSystem[]; items: Item[]; tasks: Task[]; now: number }) {
  const years = spentByYear(events);
  const currentYear = String(new Date(now).getFullYear());
  const [picked, setPicked] = useState<string | undefined>();
  if (!hasLoggedCosts(events)) {
    return (
      <Section title="What you’ve spent">
        <p className="section-foot">No costs logged yet. Add what a job cost when you mark it done, or in Service history.</p>
      </Section>
    );
  }
  const withCosts = years.filter((y) => y.count > 0);
  const fallback = withCosts.some((y) => y.year === currentYear) ? currentYear : withCosts[0].year;
  const choice = picked && (picked === ALL || years.some((y) => y.year === picked)) ? picked : fallback;
  const shown = choice === ALL ? years : years.filter((y) => y.year === choice);
  const total = shown.reduce((sum, y) => sum + y.total, 0);
  const unpriced = shown.reduce((sum, y) => sum + y.unpriced, 0);
  const bySystem = spentBySystem(events, systems, items, tasks, choice === ALL ? undefined : choice);

  return (
    <Section
      title="What you’ve spent"
      aside={<Link to="/records/service-history">Service history</Link>}
      foot={unpriced > 0 && `${unpriced} ${unpriced === 1 ? 'job has' : 'jobs have'} no cost saved, so the total may be low.`}
    >
      {years.length > 1 && (
        <Segmented
          label="Year"
          value={choice}
          onChange={setPicked}
          options={[...years.map((y) => ({ value: y.year, label: y.year })), { value: ALL, label: 'All years' }]}
        />
      )}
      <Group>
        <Row title="Total" value={<strong className="figure">{formatCurrency(Math.round(total * 100) / 100)}</strong>} />
      </Group>
      {bySystem.some((row) => row.label !== NOT_LINKED) && (
        <>
          <h3 className="spent-sub">By system</h3>
          <Group>
            {bySystem.map((row) => (
              <Row key={row.key} title={row.label} value={formatCurrency(Math.round(row.total * 100) / 100)} to={row.href} />
            ))}
          </Group>
        </>
      )}
    </Section>
  );
}

interface Props {
  tasks: Task[];
  serviceEvents: ServiceEvent[];
  systems: HomeSystem[];
  items: Item[];
  /** Every task, open or not: a finished job's system is found through its task. */
  allTasks: Task[];
  now: number;
}

/** Costs: what was spent (from Service history), then what upkeep is planned to cost (estimates). */
export function CostsView({ tasks, serviceEvents, systems, items, allTasks, now }: Props) {
  const priced = tasks.filter((task) => task.cost).length;
  const yearly = tasks.reduce((sum, task) => sum + annualCost(task), 0);
  const oneOff = tasks.filter((t) => !t.recurring).reduce((sum, task) => sum + (task.cost ?? 0), 0);
  // The calendar's own days, so a monthly job counts every time it comes round. The early start takes in overdue ones.
  const today = new Date(now);
  const next90 = jobsByDay(tasks, [], '1970-01-01', toDateInput(addDays(today, 90)), toDateInput(today));
  const soonCost = [...next90.values()].flatMap((day) => [...day.due, ...day.repeats]).reduce((sum, task) => sum + (task.cost ?? 0), 0);

  return (
    <>
      <SpentSection events={serviceEvents} systems={systems} items={items} tasks={allTasks} now={now} />
      {priced === 0 ? (
        <Section title="Planned upkeep">
          <p className="section-foot">No planned costs yet. Add a cost to a task and you’ll see what upkeep runs each year.</p>
        </Section>
      ) : (
        <Section
          title="Planned upkeep"
          foot={
            priced === tasks.length
              ? 'Based on the cost you entered for each task. These are estimates, not what you spent.'
              : `${priced} of ${tasks.length} tasks ${priced === 1 ? 'has' : 'have'} a cost. These are estimates, not what you spent.`
          }
        >
          <Group>
            {yearly > 0 && <Row title="Upkeep per year" value={<strong className="figure">{formatCurrency(Math.round(yearly))}</strong>} />}
            <Row title="Next 90 days" value={formatCurrency(Math.round(soonCost))} />
            {oneOff > 0 && <Row title="Open repairs and projects" value={formatCurrency(Math.round(oneOff))} />}
          </Group>
        </Section>
      )}
    </>
  );
}
