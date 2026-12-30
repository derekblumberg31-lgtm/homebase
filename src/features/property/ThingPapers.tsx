import { Link } from 'react-router-dom';
import { useData } from '../../data/DataProvider';
import { EmptyState, Group, Row, Section } from '../../ui/layout';
import { RECORD_KIND_LABEL } from '../records/labels';

/** The receipts, manuals and other paperwork kept for one item or car. Its warranties have a section of their own. */
export function ThingPapers({ itemId, empty }: { itemId: string; empty: string }) {
  const records = useData().records.filter((r) => r.itemId === itemId && r.kind !== 'warranty' && r.kind !== 'insurance');
  return (
    <Section title="Paperwork" aside={<Link to={`/records?new=receipt&itemId=${itemId}`}>Add</Link>}>
      {records.length === 0 ? (
        <div className="group">
          <EmptyState inline title="No paperwork yet" body={empty} />
        </div>
      ) : (
        <Group>
          {records.map((record) => (
            <Row key={record.id} title={record.title} sub={RECORD_KIND_LABEL[record.kind]} to={`/records/${record.id}`} />
          ))}
        </Group>
      )}
    </Section>
  );
}
