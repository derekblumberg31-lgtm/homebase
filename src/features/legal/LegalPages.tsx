import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { cloudConfig } from '../../cloud/config';
import { readFlag, writeFlag } from '../../lib/deviceFlags';
import { useSession } from '../../session/session';
import { Page } from '../../ui/layout';
import { useDialogFocus } from '../../ui/overlays';
import { LEGAL_EFFECTIVE, LEGAL_VERSION, legalContact, licenceList, privacyDoc, termsDoc, type LegalDoc } from './legal';

/** True once this device has agreed to the current terms and privacy policy. */
export function hasAgreed(): boolean {
  return readFlag('homebase:terms-accepted') === LEGAL_VERSION;
}

export function recordAgreement(): void {
  writeFlag('homebase:terms-accepted', LEGAL_VERSION);
}

/** Legal pages open before a home exists too, so they stand outside the app shell. */
function useBack() {
  const { ready } = useSession();
  return ready ? { to: '/settings', label: 'Settings' } : { to: '/welcome', label: 'Back' };
}

function DocBody({ doc }: { doc: LegalDoc }) {
  return (
    <article className="legal">
      <p className="legal-meta">Effective {LEGAL_EFFECTIVE}</p>
      {doc.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.body.map((block, i) =>
            typeof block === 'string' ? (
              <p key={i}>{block}</p>
            ) : (
              <ul key={i}>
                {block.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ),
          )}
        </section>
      ))}
    </article>
  );
}

export function LegalPage({ doc }: { doc: 'privacy' | 'terms' }) {
  const back = useBack();
  const cloud = Boolean(cloudConfig());
  const content = doc === 'privacy' ? privacyDoc(cloud, legalContact()) : termsDoc(cloud, legalContact());
  const other = doc === 'privacy' ? { to: '/legal/terms', label: 'Terms of use' } : { to: '/legal/privacy', label: 'Privacy policy' };
  return (
    <main className="legal-shell" id="main">
      <Page title={content.title} subtitle={content.summary} back={back}>
        <DocBody doc={content} />
        <p className="page-note">
          See also the <Link to={other.to}>{other.label}</Link> and the <Link to="/legal/licences">Open-source licences</Link>.
        </p>
      </Page>
    </main>
  );
}

export function LicencesPage() {
  const back = useBack();
  return (
    <main className="legal-shell" id="main">
      <Page title="Open-source licences" subtitle="Software that ships inside Homebase, and the licence each is under." back={back}>
        <article className="legal">
          <ul>
            {licenceList(Boolean(cloudConfig())).map((item) => (
              <li key={item.name}>
                <strong>{item.name}</strong>: {item.licence}
                {item.note ? `. ${item.note}` : ''}
              </li>
            ))}
          </ul>
          <p>
            The notices for the key and label readers are in <a href={`${import.meta.env.BASE_URL}engine/vendor/LICENSES.txt`}>LICENSES.txt</a>. Each project’s full licence text is published with its
            source code.
          </p>
        </article>
      </Page>
    </main>
  );
}

/** The sentence under a button that says what pressing it agrees to. */
export function AgreeLine({ lead }: { lead: string }) {
  return (
    <p className="agree-line">
      {lead}, you agree to the <Link to="/legal/terms">Terms of use</Link> and <Link to="/legal/privacy">Privacy policy</Link>.
    </p>
  );
}

/**
 * Asks once per version of the terms. Someone who set up their home before the terms existed, or who
 * arrived by restoring a backup or signing in, agrees here before using the app.
 */
export function TermsGate() {
  const [agreed, setAgreed] = useState(hasAgreed);
  if (agreed) return null;
  return (
    <TermsDialog
      onAgree={() => {
        recordAgreement();
        setAgreed(true);
      }}
    />
  );
}

function TermsDialog({ onAgree }: { onAgree: () => void }) {
  const titleId = useId();
  // Escape does nothing here: the only ways on are to agree or to read the documents.
  const ref = useDialogFocus(() => {});
  return createPortal(
    <div className="alert-overlay">
      <div ref={ref} className="alert" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="alert-content">
          <h2 id={titleId}>Terms and privacy</h2>
          <div className="alert-message">
            Homebase gives general guidance, not professional advice, and it is not an emergency service. To carry on, agree to the <Link to="/legal/terms">Terms of use</Link> and{' '}
            <Link to="/legal/privacy">Privacy policy</Link>.
          </div>
        </div>
        <div className="alert-actions is-stacked">
          <button type="button" className="is-confirm" onClick={onAgree} data-autofocus>
            Agree and continue
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
