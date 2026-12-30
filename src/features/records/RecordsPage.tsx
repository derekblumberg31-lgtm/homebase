import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import type { HomeRecord, RecordKind } from '../../data/types';
import { formatCurrency, formatDate } from '../../lib/dates';
import { useCloseLink } from '../../lib/useCloseLink';
import { Chips } from '../../ui/controls';
import { EmptyState, Group, Page, Row, Section } from '../../ui/layout';
import { useToast } from '../../ui/overlays';
import { CoverRow } from './CoverParts';
import { coversFor } from './coverage';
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

  function closeForm() {
    setAdding(null);
    if (newKind) closeLink();
  }

  const sections: { id: Exclude<Filter, 'all'>; title: string; rows: ReactElement[]; add: { kind: RecordKind; label: string } }[] = [
    {
      id: 'warranties',
      title: 'Warranty vault',
      rows: covers.map((cover) => <CoverRow key={cover.id} cover={cover} now={now} />),
      add: { kind: 'warranty', label: 'Add a warranty' },
    },
    {
      id: 'paperwork',
      title: 'Receipts, manuals and documents',
      rows: byKind('paperwork'),
      add: { kind: 'receipt', label: 'Add a receipt' },
    },
    {
      id: 'contractors',
      title: 'Contractors',
      rows: byKind('contractors'),
      add: { kind: 'contractor', label: 'Add a contractor' },
    },
    {
      id: 'notes',
      title: 'Household notes',
      rows: byKind('notes'),
      add: { kind: 'note', label: 'Add a note' },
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
      search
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
          {/* The sections below say the same; the filter earns its line once they run past a screen. */}
          {(data.records.length > 8 || filter !== 'all') && (
            <div className="section records-tools">
              <Chips label="Show" value={filter} onChange={setFilter} options={FILTERS} />
            </div>
          )}

          {visible.map((section) => (
            <Section key={section.id} title={section.title}>
              <Group>{section.rows.length ? section.rows : <Row title={section.add.label} tone="action" onClick={() => setAdding(section.add.kind)} />}</Group>
            </Section>
          ))}
        </>
      )}

      <Section>
        <Group>
          <Row title="Service history" value={data.serviceEvents.length || undefined} to="/records/service-history" />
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
