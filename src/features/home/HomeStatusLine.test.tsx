import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { HomeStatusLine } from './HomeStatusLine';

it('puts only the overdue clause in the overdue style', () => {
  const html = renderToStaticMarkup(<HomeStatusLine status={{ waiting: 3, tone: 'overdue', clauses: ['2 jobs are overdue', '1 more is due this week'], text: '2 jobs are overdue, and 1 more is due this week' }} />);
  expect(html).toContain('<span class="home-status-clause is-overdue">2 jobs are overdue</span>, and 1 more is due this week');
  expect(renderToStaticMarkup(<HomeStatusLine status={{ waiting: 2, tone: 'attention', clauses: ['2 jobs are due this week'], text: '2 jobs are due this week' }} />)).not.toContain('is-overdue');
});
