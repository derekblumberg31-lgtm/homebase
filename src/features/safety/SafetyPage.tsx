import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useData } from '../../data/DataProvider';
import type { HomeRecord, RecordKind } from '../../data/types';
import { ChevronRight, Phone } from '../../ui/Icons';
import { Group, Page, Row, Section } from '../../ui/layout';
import type { StarterStepId } from '../home/starter';
import { RecordForm } from '../records/RecordForm';
import { PrintLine } from '../report/PrintLine';
import { CONTACT_ROLES, contactsFor, emergencyLine, noGas, otherContacts, ROLE_VENDOR, SHUTOFFS, shutoffLocation, shutoffRecord, telHref } from './safety';
import { PhotoThumb, ShutoffSheet } from './ShutoffSheet';

/** Shutoffs and who to call, read in a hurry: only what the homeowner saved, with the place or the number loudest. */
export function SafetyPage() {
  const data = useData();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<StarterStepId | null>(null);
  const [draft, setDraft] = useState<{ kind: RecordKind; vendor?: string } | null>(null);
  const roles = CONTACT_ROLES.map((r) => ({ ...r, contacts: contactsFor(data, r.role) }));

  return (
    <Page
      title="Shutoffs and who to call"
      subtitle={
        <>
          {emergencyLine(data)}
          <PrintLine />
        </>
      }
      back={{ to: '/property', label: 'Property' }}
    >
      <Section title="Shutoffs">
        <Group>
          {SHUTOFFS.map(({ id, label }) => {
            if (id === 'gas-shutoff' && noGas(data)) return <Row key={id} title={label} sub="No gas in this home" />;
            const where = shutoffLocation(data, id);
            const photoId = shutoffRecord(data, id)?.fileIds[0];
            const saved = Boolean(where || photoId);
            return (
              <button key={id} type="button" className={`row ${saved ? '' : 'report-controls'}`} onClick={() => setEditing(id)}>
                <span className="row-main">
                  <span className="safety-label">{label}</span>
                  <span className={`safety-where ${saved ? '' : 'is-empty'}`}>{where ?? (photoId ? 'See the photo' : 'Not saved yet')}</span>
                </span>
                {photoId && <PhotoThumb fileId={photoId} alt={`Photo of the ${label.toLowerCase()}`} />}
                <ChevronRight size={17} className="row-chevron" />
              </button>
            );
          })}
        </Group>
      </Section>

      <Section title="Who to call">
        <Group>
          {roles.flatMap(({ role, label, contacts }) => contacts.map((contact) => <ContactRow key={role + contact.id} role={label} contact={contact} />))}
          {otherContacts(data).map((contact) => (
            <ContactRow key={contact.id} role={contact.vendor} contact={contact} />
          ))}
          {roles
            .filter(({ contacts }) => !contacts.length)
            .map(({ role, label }) => (
              <button key={role} type="button" className="row report-controls" onClick={() => setDraft(role === 'insurer' ? { kind: 'insurance' } : { kind: 'contractor', vendor: ROLE_VENDOR[role] })}>
                <span className="row-main">
                  <span className="row-title">{label}</span>
                </span>
                <span className="row-value">Add</span>
                <ChevronRight size={17} className="row-chevron" />
              </button>
            ))}
        </Group>
      </Section>

      {editing && <ShutoffSheet id={editing} onClose={() => setEditing(null)} />}
      {draft && (
        <RecordForm
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={(r) => {
            setDraft(null);
            navigate(`/records/${r.id}`);
          }}
        />
      )}
    </Page>
  );
}

/** The whole row calls, so a wet thumb can't miss. The record opens from the arrow at the end. */
function ContactRow({ role, contact }: { role?: string; contact: HomeRecord }) {
  const tel = telHref(contact.phone);
  const to = `/records/${contact.id}`;
  const text = (
    <span className="row-main">
      <span className="safety-label">{[role, contact.title].filter(Boolean).join(' · ')}</span>
      <span className={contact.phone ? 'safety-number' : 'safety-where is-empty'}>{contact.phone || 'No phone number'}</span>
    </span>
  );
  if (!tel) {
    return (
      <Link className="row" to={to}>
        {text}
        <ChevronRight size={17} className="row-chevron" />
      </Link>
    );
  }
  return (
    <div className="row safety-contact">
      <a className="safety-contact-main" href={tel}>
        <span className="visually-hidden">Call</span>
        {text}
        <Phone size={22} />
      </a>
      <Link className="round-button safety-open" to={to} aria-label={`Open ${contact.title}`}>
        <ChevronRight size={17} />
      </Link>
    </div>
  );
}
