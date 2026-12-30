import type { HomeStatus } from './insights';

/** The sentence under the home's name. Only the overdue clause is red; the rest stays gray. */
export function HomeStatusLine({ status }: { status: HomeStatus }) {
  if (status.tone !== 'overdue') return <span className="home-status">{status.text}</span>;
  const [first, second] = status.clauses;
  return (
    <span className="home-status">
      <span className="home-status-clause is-overdue">{first}</span>
      {second && `, and ${second}`}
    </span>
  );
}
