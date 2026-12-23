import { Skeleton } from '../ui/layout';

export function PageLoading() {
  return (
    <div className="page">
      <div className="section">
        <Skeleton rows={4} label="Opening Homebase" />
      </div>
    </div>
  );
}
