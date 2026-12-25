import { useData, useNow } from '../../data/DataProvider';
import { longDate } from './report';

/** On paper only: which home this is, and the day it was printed. */
export function PrintLine() {
  const { property } = useData();
  const now = useNow();
  return (
    <span className="print-only">
      {property?.nickname || 'Our home'}, {longDate(now)}
    </span>
  );
}
