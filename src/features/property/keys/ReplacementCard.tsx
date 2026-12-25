import type { ReactNode } from 'react';
import { CodeTag } from './CodeTag';

/** Answers "what do I ask for at the counter?": the code tag, the maker, and how sure we are. */
export function ReplacementCard({
  code,
  name,
  line,
  source,
  notes,
  verify,
  children,
}: {
  code: string;
  name: string;
  line?: string;
  source?: string;
  notes?: string;
  verify?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="group replacement">
      <div className="replacement-head">
        <CodeTag code={code} large />
        <div className="replacement-copy">
          <p className="replacement-name">{name}</p>
          <p className="row-sub">{line || 'Needs a clearer stamp, or your correction.'}</p>
        </div>
      </div>
      {source && <p className="replacement-meta">{source}</p>}
      {children}
      {notes && <p className="replacement-note">{notes}</p>}
      <p className="replacement-note">
        This comes from a photo and can be wrong, so take the original key with you{verify ? ' and have the shop confirm the blank' : ''}. Only copy keys you own or are allowed to copy.
      </p>
    </div>
  );
}
