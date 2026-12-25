import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import type { HomeRecord, RecordKind } from '../../data/types';
import { formatCurrency, formatDate } from '../../lib/dates';
import { useCloseLink } from '../../lib/useCloseLink';
import { Chips } from '../../ui/controls';
import { Plus } from '../../ui/Icons';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { useToast } from '../../ui/overlays';
import { CoverRow } from './CoverParts';
import { coversFor, endingWithin } from './coverage';
import { RECORD_KIND_LABEL } from './labels';
import { RecordForm } from './RecordForm';

/** The start of a note, cut at a word with an ellipsis. */
function preview(text = '', max = 110) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, clean.lastIndexOf(' ', max)).replace(/[,.;:]$/, '')}…`;
}

type Filter = 'all' | 'warranties' | 'paperwork' | 'contractors' | 'notes';

const FILTER_KINDS: Record<'paperwork' | 'contractors' | 'notes', RecordKind[]> = {
  paperwork: ['receipt', 'invoice', 'manual', 'permit', 'inspection', 'other'],
  contractors: ['contractor'],
  notes: ['note'],
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'warranties', label: 'Warranties' },
  { value: 'paperwork', label: 'Receipts and manuals' },
  { value: 'contractors', label: 'Contractors' },
  { value: 'notes', label: 'Notes' },
];

/** Records: the Warranty vault, paperwork, contractors and household notes, plus Service history. */
export function RecordsPage() {
  const data = useData();
  const toast = useToast();
  const now = useNow();
  const closeLink = useCloseLink();
  const [params] = useSearchParams();
  const asked = params.get('new');
  const newKind = asked && asked in RECORD_KIND_LABEL ? (asked as RecordKind) : null;
  const [adding, setAdding] = useState<RecordKind | null>(newKind);
  const [filter, setFilter] = useState<Filter>(() => (['warranties', 'paperwork', 'contractors', 'notes'].includes(params.get('show') ?? '') ? (params.get('show') as Filter) : 'all'));
  useEffect(() => {
    if (newKind) setAdding(newKind);
  }, [newKind]);
  const itemOf = (id?: string) => data.items.find((i) => i.id === id);
  const records = useMemo(() => [...data.records].sort((a, b) => (b.date ?? b.createdAt).localeCompare(a.date ?? a.createdAt)), [data.records]);
  const byKind = (f: 'paperwork' | 'contractors' | 'notes') => records.filter((r) => FILTER_KINDS[f].includes(r.kind)).map(rowFor);
  const covers = coversFor(data, now);
  const ending = endingWithin(data, now).length;

  function closeForm() {
    setAdding(null);
    if (newKind) closeLink();
  }

  const sections: { id: Exclude<Filter, 'all'>; title: string; rows: ReactElement[]; empty: { title: string; body: string; kind: RecordKind; action: string } }[] = [
    {
      id: 'warranties',
      title: 'Warranty vault',
      rows: covers.map((cover) => <CoverRow key={cover.id} cover={cover} now={now} />),
      empty: { title: 'No warranties yet', body: 'Save warranties and insurance with their end dates. Homebase reminds you two months before one runs out.', kind: 'warranty', action: 'Add a warranty' },
    },
    {
      id: 'paperwork',
      title: 'Receipts, manuals and documents',
      rows: byKind('paperwork'),
      empty: { title: 'No paperwork filed', body: 'Snap the receipt for a new appliance, or save a manual so the model number is always at hand.', kind: 'receipt', action: 'Add a receipt' },
    },
    {
      id: 'contractors',
      title: 'Contractors',
      rows: byKind('contractors'),
      empty: { title: 'No contractors saved', body: 'Keep the plumber, electrician and HVAC company you trust, with their numbers, in one place.', kind: 'contractor', action: 'Add a contractor' },
    },
    {
      id: 'notes',
      title: 'Household notes',
      rows: byKind('notes'),
      empty: { title: 'No notes yet', body: 'Alarm codes, where the shutoff valves are, which breaker runs the garage.', kind: 'note', action: 'Add a note' },
    },
  ];
  const visible = filter === 'all' ? sections : sections.filter((s) => s.id === filter);

  function rowFor(r: HomeRecord) {
    const item = itemOf(r.itemId);
    if (r.kind === 'contractor') return <Row key={r.id} title={r.title} sub={[r.vendor, r.phone].filter(Boolean).join(' · ') || 'Add a phone number'} wrap to={`/records/${r.id}`} />;
    if (r.kind === 'note') return <Row key={r.id} title={r.title} sub={preview(r.notes) || 'Empty note'} wrap to={`/records/${r.id}`} />;
    return (
      <Row
        key={r.id}
        title={r.title}
        sub={[RECORD_KIND_LABEL[r.kind], r.date ? formatDate(r.date) : null, item?.name ?? r.vendor].filter(Boolean).join(' · ')}
        value={r.amount != null ? formatCurrency(r.amount) : undefined}
        wrap
        to={`/records/${r.id}`}
      />
    );
  }

  return (
    <Page
      title="Records"
      subtitle={data.records.length ? `${data.records.length} ${data.records.length === 1 ? 'record' : 'records'}${ending ? ` · ${ending} ending soon` : ''}` : 'Warranties, receipts, manuals, contractors and notes'}
      profile
      actions={
        <button type="button" className="round-button is-add" aria-label="Add a record" onClick={() => setAdding('warranty')}>
          <Plus size={20} />
        </button>
      }
    >
      {data.records.length === 0 && covers.length === 0 ? (
        <div className="section">
          <EmptyState
            primary
            title="Keep your home’s paperwork in one place"
            body="Start with the documents you’d hunt for in an emergency: the water heater warranty, the furnace manual, the plumber’s number."
            action={{ label: 'Add a warranty', onClick: () => setAdding('warranty') }}
            secondary={{ label: 'Save a contractor', onClick: () => setAdding('contractor') }}
          />
        </div>
      ) : (
        <>
          <div className="section records-tools">
            <Chips label="Show" value={filter} onChange={setFilter} options={FILTERS} />
          </div>

          {visible.map((section) =>
            section.rows.length === 0 && filter === 'all' ? (
              <Section key={section.id} title={section.title}>
                <div className="group">
                  <div className="inline-empty">
                    <p>{section.empty.body}</p>
                    <button type="button" className="text-button" onClick={() => setAdding(section.empty.kind)}>
                      {section.empty.action}
                    </button>
                  </div>
                </div>
              </Section>
            ) : section.rows.length === 0 ? (
              <Section key={section.id} title={section.title}>
                <EmptyState
                  inline
                  title={section.empty.title}
                  body={section.empty.body}
                  action={{ label: section.empty.action, onClick: () => setAdding(section.empty.kind) }}
                />
              </Section>
            ) : (
              <Section key={section.id} title={section.title} aside={String(section.rows.length)}>
                <Group>{section.rows}</Group>
              </Section>
            ),
          )}
        </>
      )}

      <Section title="Service history">
        <Group>
          <Row
            title="Everything done around the home"
            sub={data.serviceEvents.length ? `${data.serviceEvents.length} ${data.serviceEvents.length === 1 ? 'job' : 'jobs'} recorded` : 'Filled in as you mark tasks done'}
            to="/records/service-history"
          />
        </Group>
      </Section>

      {adding && (
        <RecordForm
          key={adding}
          draft={{ kind: adding, itemId: params.get('itemId') ?? undefined, systemId: params.get('systemId') ?? undefined, title: params.get('title') ?? undefined, notes: params.get('notes') ?? undefined, vendor: params.get('vendor') ?? undefined }}
          onClose={closeForm}
          onSaved={(r) => {
            closeForm();
            toast(`${r.title} saved`);
          }}
        />
      )}
    </Page>
  );
}
