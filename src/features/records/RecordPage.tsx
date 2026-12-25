import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useData, useNow, useStore } from '../../data/DataProvider';
import type { StoredFile } from '../../data/types';
import { formatCurrency, formatDate, toDateInput } from '../../lib/dates';
import { formatBytes } from '../../lib/images';
import { mailHref } from '../../lib/links';
import { createImageUrl, isInlineImageType, openStoredFile } from '../../lib/safeFile';
import { EmptyState, Group, Page, Row, Section, Skeleton } from '../../ui/layout';
import { Mail, Phone } from '../../ui/Icons';
import { Confirm, useToast } from '../../ui/overlays';
import { telHref } from '../safety/safety';
import { CoverActions, CoverHero } from './CoverParts';
import { claimFacts, coversFor } from './coverage';
import { damageReportHref } from './damageReport';
import { RECORD_KIND_LABEL } from './labels';
import { RecordForm } from './RecordForm';

function useFiles(ids: string[]) {
  const store = useStore();
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(ids.map((id) => store.getFile(id))).then((list) => live && setFiles(list.filter((f): f is StoredFile => Boolean(f))));
    return () => {
      live = false;
    };
    // `key` stands in for the ids array so a new array with the same ids doesn't refetch.
  }, [key, store]);
  return files;
}

export function RecordPage() {
  const { recordId } = useParams();
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const record = data.records.find((r) => r.id === recordId);
  const files = useFiles(record?.fileIds ?? []);

  if (!record) {
    return (
      <Page title="Record" back={{ to: '/records', label: 'Records' }}>
        <div className="section">
          <EmptyState primary title="This record isn’t here" body="It may have been deleted." action={{ label: 'Back to Records', to: '/records' }} />
        </div>
      </Page>
    );
  }

  const item = data.items.find((i) => i.id === record.itemId);
  const system = data.systems.find((s) => s.id === record.systemId);
  const thing = system ?? item;
  const thingTo = system ? `/property/systems/${system.id}` : `/property/items/${item?.id}`;
  const cover = coversFor(data, now).find((c) => c.record?.id === record.id);
  const facts = cover && record.kind === 'warranty' ? claimFacts(data, cover) : [];
  const today = toDateInput();

  function open(file: StoredFile) {
    // Only inert types open in a tab; anything else (HTML, SVG, unknown) is saved to the device instead.
    openStoredFile(file);
  }

  return (
    <Page title={record.title} subtitle={RECORD_KIND_LABEL[record.kind]} back={{ to: '/records', label: 'Records' }} actions={<button type="button" className="button is-quiet" onClick={() => setEditing(true)}>Edit</button>}>
      {cover && <CoverHero cover={cover} now={now} />}
      {cover && <CoverActions cover={cover} primary />}
      {record.kind === 'insurance' && (
        <div className="button-stack task-actions">
          <Link className="button is-secondary is-block" to={damageReportHref()}>
            Write a damage report
          </Link>
        </div>
      )}

      {thing && (
        <Section title={facts.length ? 'What they’ll ask for' : 'For'}>
          <Group>
            <Row title={thing.name} sub={facts.length ? undefined : [thing.brand, thing.model].filter(Boolean).join(' ') || undefined} to={thingTo} />
            {facts.map((f) => (
              <Row
                key={f.label}
                title={f.label}
                value={f.value ?? 'Add'}
                label={f.value ? undefined : `Add the ${f.label.toLowerCase()}`}
                to={f.value && f.label !== 'Receipt' ? undefined : f.to}
              />
            ))}
          </Group>
        </Section>
      )}
      {record.kind === 'warranty' && !thing && (
        <Section>
          <Group>
            <Row title="Say what it covers" sub="Link the appliance or system, and its model and serial number are ready for a claim." wrap onClick={() => setEditing(true)} chevron />
          </Group>
        </Section>
      )}

      {(record.phone || record.email) && (
        <Section title="Contact">
          <div className="group">
            {record.phone &&
              (telHref(record.phone) ? (
                <a className="row" href={telHref(record.phone)}>
                  <span className="row-lead"><Phone size={18} /></span>
                  <span className="row-main"><span className="row-title">{record.phone}</span><span className="row-sub">Call</span></span>
                </a>
              ) : (
                <div className="row">
                  <span className="row-lead"><Phone size={18} /></span>
                  <span className="row-main"><span className="row-title">{record.phone}</span></span>
                </div>
              ))}
            {record.email &&
              (mailHref(record.email) ? (
                <a className="row" href={mailHref(record.email)}>
                  <span className="row-lead"><Mail size={18} /></span>
                  <span className="row-main"><span className="row-title">{record.email}</span><span className="row-sub">Email</span></span>
                </a>
              ) : (
                <div className="row">
                  <span className="row-lead"><Mail size={18} /></span>
                  <span className="row-main"><span className="row-title">{record.email}</span></span>
                </div>
              ))}
          </div>
        </Section>
      )}

      <Section>
        <Group>
          {cover && !cover.ends && <Row title="Ends" value="Add" label="Add an end date" onClick={() => setEditing(true)} chevron />}
          {record.date && <Row title={record.kind === 'warranty' ? 'Started' : 'Date'} value={formatDate(record.date)} />}
          {!cover && record.expiresAt && <Row title={record.expiresAt < today ? 'Ended' : 'Ends'} value={formatDate(record.expiresAt)} />}
          {record.vendor && <Row title={record.kind === 'contractor' ? 'Trade' : 'From'} value={record.vendor} />}
          {record.amount != null && <Row title="Amount" value={formatCurrency(record.amount)} />}
          {!cover && !record.date && !record.expiresAt && !record.vendor && record.amount == null && !record.phone && !record.email && record.kind !== 'note' && (
            <Row title="No details yet" sub={record.kind === 'contractor' ? 'Add their trade, phone and email with Edit.' : 'Add dates, the seller and the amount with Edit.'} wrap />
          )}
        </Group>
      </Section>

      {record.notes && (
        <Section title={record.kind === 'note' ? 'Note' : 'Notes'}>
          <div className="group note-card">{record.notes}</div>
        </Section>
      )}

      <Section title="Files">
        {files === null ? (
          <Skeleton rows={1} label="Loading files" />
        ) : files.length === 0 ? (
          <div className="group">
            <EmptyState inline title="No files attached" body="Add a photo or PDF of the document with Edit." />
          </div>
        ) : (
          <>
            {files.some((f) => isInlineImageType(f.type)) && (
              <div className="photo-grid">
                {files.filter((f) => isInlineImageType(f.type)).map((f) => (
                  <FileImage key={f.id} file={f} />
                ))}
              </div>
            )}
            <div className="section">
              <Group>
                {files.map((f) => (
                  <Row key={f.id} title={f.name} sub={formatBytes(f.size)} onClick={() => open(f)} chevron />
                ))}
              </Group>
            </div>
          </>
        )}
      </Section>

      <div className="button-stack">
        <button type="button" className="button is-danger-quiet" onClick={() => setDeleting(true)}>
          Delete record
        </button>
      </div>

      {editing && (
        <RecordForm
          record={record}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            toast('Saved');
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="Delete this record?"
          message="Its attached files are deleted too. This can’t be undone."
          confirmLabel="Delete"
          destructive
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            await store.remove('records', record.id);
            for (const id of record.fileIds) await store.removeFile(id).catch(() => {});
            navigate('/records', { replace: true });
            toast(`${record.title} deleted`);
          }}
        />
      )}
    </Page>
  );
}

function FileImage({ file }: { file: StoredFile }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = createImageUrl(file);
    if (!u) return;
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? <img src={url} alt={file.name} /> : null;
}
