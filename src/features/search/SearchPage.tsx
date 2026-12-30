import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '../../data/DataProvider';
import { plural } from '../../lib/plural';
import { SearchField } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { searchHome } from './search';

/** One box for the whole home. The words are kept in the address too, so Back from a result returns to the same list. */
export function SearchPage() {
  const data = useData();
  const [params, setParams] = useSearchParams();
  // The box has its own copy: the address updates a moment later, which would lose letters typed quickly.
  const [query, setQuery] = useState(params.get('q') ?? '');
  const results = useRef<HTMLDivElement>(null);
  const typed = query.trim();
  const groups = useMemo(() => searchHome(data, query), [data, query]);
  const count = groups.reduce((sum, g) => sum + g.hits.length, 0);

  function type(next: string) {
    setQuery(next);
    setParams(next ? { q: next } : {}, { replace: true });
  }

  return (
    <Page title="Search" back={{ to: '/tasks', label: 'Tasks' }}>
      {/* Return goes to the first result, which also puts a phone's keyboard away. */}
      <form
        className="section"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          results.current?.querySelector('a')?.focus();
        }}
      >
        {/* Back to a list of results leaves the page where it was, so the box takes focus only when it opens empty. */}
        <SearchField value={query} onChange={type} label="Search your home" placeholder="Filter, warranty, plumber" autoFocus={!query} />
      </form>
      <p className="visually-hidden" role="status">
        {typed ? plural(count, 'result') : ''}
      </p>
      <div ref={results}>
        {!typed ? (
          <p className="section-foot">Finds tasks, records, systems, belongings, keys, rooms and service history. Try a name, a brand, a serial number or a word from a note.</p>
        ) : count === 0 ? (
          <div className="section">
            <EmptyState title={`Nothing matches “${typed}”`} body="Try one word, or part of a brand or name." action={{ label: 'Ask Homie instead', to: `/assistant?q=${encodeURIComponent(typed)}` }} />
          </div>
        ) : (
          groups.map((group) => (
            <Section key={group.label} title={group.label}>
              <Group>
                {group.hits.map((h) => (
                  <Row key={h.id} title={h.title} sub={h.sub} to={h.to} wrap />
                ))}
              </Group>
            </Section>
          ))
        )}
      </div>
    </Page>
  );
}
