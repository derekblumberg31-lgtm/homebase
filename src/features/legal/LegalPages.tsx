import { Link } from 'react-router-dom';
import { cloudConfig } from '../../cloud/config';
import { useSession } from '../../session/session';
import { Page } from '../../ui/layout';
import { AI_ANSWERS } from '../../cloud/aiAnswers';
import { GOOGLE_CALENDAR } from '../../cloud/googleCalendar';
import { LEGAL_EFFECTIVE, legalContact, licenceList, privacyDoc, termsDoc, type LegalDoc } from './legal';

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
  const content = doc === 'privacy' ? privacyDoc(cloud, legalContact(), AI_ANSWERS, GOOGLE_CALENDAR) : termsDoc(cloud, legalContact(), AI_ANSWERS);
  const other = doc === 'privacy' ? { to: '/legal/terms', label: 'Terms of use' } : { to: '/legal/privacy', label: 'Privacy policy' };
  return (
    <main className="legal-shell" id="main">
      <Page title={content.title} subtitle={content.summary} back={back}>
        <DocBody doc={content} />
        <p className="page-note">
          See also the <Link to={other.to}>{other.label}</Link> and the <Link to="/legal/licences">Open-source licenses</Link>.
        </p>
      </Page>
    </main>
  );
}

export function LicencesPage() {
  const back = useBack();
  return (
    <main className="legal-shell" id="main">
      <Page title="Open-source licenses" subtitle="Software that ships inside Homebase, and the license each is under." back={back}>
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
            The notices for the key and label readers are in <a href={`${import.meta.env.BASE_URL}engine/vendor/LICENSES.txt`}>LICENSES.txt</a>. Each project’s full license text is published with its
            source code.
          </p>
        </article>
      </Page>
    </main>
  );
}
