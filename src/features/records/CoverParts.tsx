import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData, useNow } from '../../data/DataProvider';
import { formatDate, formatDateShort } from '../../lib/dates';
import { mailHref } from '../../lib/links';
import { FormGroup, TextArea } from '../../ui/controls';
import { Mail, Phone } from '../../ui/Icons';
import { Group, Row, Section } from '../../ui/layout';
import { Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { telHref } from '../safety/safety';
import { canClaim, checkJob, claimContact, claimFacts, claimText, coversFor, coversOf, endsText, leftText, timeLeft, type Cover } from './coverage';

/** What it covers, without repeating a name the title already has: "Bosch" under "Dishwasher warranty". */
function coversText({ title, system, item }: Cover) {
  const on = system ?? item;
  return on && [on.brand, title.toLowerCase().includes(on.name.toLowerCase()) ? null : on.name].filter(Boolean).join(' ');
}

/** One warranty in a list. On the page of the thing it covers, `here` leaves out the thing's name and the link back to itself. */
export function CoverRow({ cover, now, here = false }: { cover: Cover; now: number; here?: boolean }) {
  const left = leftText(cover, now);
  return (
    <Row
      title={cover.title}
      sub={[endsText(cover), here ? null : coversText(cover)].filter(Boolean).join(' · ')}
      value={cover.state === 'ended' || !left ? undefined : <span className={cover.state === 'soon' ? 'is-soon' : undefined}>{left}</span>}
      wrap
      to={here && !cover.record ? undefined : cover.to}
    />
  );
}

/** The one big line on a warranty's page: how long it still runs. */
export function CoverHero({ cover, now }: { cover: Cover; now: number }) {
  const left = timeLeft(cover, now);
  if (!cover.ends) return null;
  const word = !left ? 'Ended' : left.value === 0 ? 'Last day' : null;
  return (
    <div className="detail-hero">
      <span className={`countdown is-large ${word ? 'is-word' : ''} ${cover.state === 'soon' ? 'is-soon' : ''}`}>
        {!word && <span className="countdown-number">{left!.value}</span>}
        <span className="countdown-unit">{word ?? left!.unit}</span>
      </span>
      <p className="detail-hero-sub">{word === 'Ended' ? formatDate(cover.ends) : endsText(cover)}</p>
    </div>
  );
}

/** Make a claim, and a job to look the thing over while a repair is still covered. Nothing for a policy or once it has ended. */
export function CoverActions({ cover, primary = false }: { cover: Cover; primary?: boolean }) {
  const { tasks } = useData();
  const now = useNow();
  const [claiming, setClaiming] = useState(false);
  if (!canClaim(cover)) return null;
  const job = checkJob(cover, tasks, now);
  const planned = job?.planned;
  return (
    <div className="button-stack task-actions">
      <button type="button" className={`button is-block ${primary ? 'is-primary' : 'is-secondary'}`} onClick={() => setClaiming(true)}>
        Make a claim
      </button>
      {job && (
        <Link className="button is-quiet" to={planned ? `/tasks/${planned.id}` : job.href}>
          {planned ? `Check planned for ${formatDateShort(planned.dueDate ?? job.due, now)}` : 'Plan a check before it ends'}
        </Link>
      )}
      {claiming && <ClaimSheet cover={cover} onClose={() => setClaiming(false)} />}
    </div>
  );
}

/** The warranty section on a home system's or an item's page. */
export function ThingCover({ systemId, itemId }: { systemId?: string; itemId?: string }) {
  const data = useData();
  const now = useNow();
  const covers = coversOf(coversFor(data, now), { systemId, itemId });
  const claimable = covers.find(canClaim);
  const add = `/records?new=warranty&${systemId ? `systemId=${systemId}` : `itemId=${itemId}`}`;
  return (
    <Section title="Warranty" aside={covers.length ? <Link to={add}>Add</Link> : undefined}>
      <Group>
        {covers.map((cover) => (
          <CoverRow key={cover.id} cover={cover} now={now} here />
        ))}
        {covers.length === 0 && <Row title="Add its warranty" sub="Homebase tells you two months before it ends" wrap to={add} />}
      </Group>
      {claimable && <CoverActions cover={claimable} />}
    </Section>
  );
}

/** On a repair: a reminder to try the warranty before paying. Inside a form it has no link, which would leave the form. */
export function StillCovered({ systemId, itemId, inForm = false }: { systemId?: string; itemId?: string; inForm?: boolean }) {
  const data = useData();
  const now = useNow();
  const cover = coversOf(coversFor(data, now), { systemId, itemId }).find((c) => c.ends && canClaim(c));
  if (!cover) return null;
  return (
    <div className="section">
      <p className="callout">
        <b>Covered until {formatDate(cover.ends!)}.</b> Check {inForm ? 'the warranty' : <Link to={cover.to}>the warranty</Link>} before you pay for this.
      </p>
    </div>
  );
}

/** Writes the claim from what's saved, shows what is still missing, and hands it to email, a message or the phone. */
export function ClaimSheet({ cover, onClose }: { cover: Cover; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const facts = claimFacts(data, cover);
  const missing = facts.filter((f) => !f.value);
  const contact = claimContact(data, cover);
  const text = claimText(cover, facts, problem || '…');
  const mail = mailHref(contact.email);
  const call = telHref(contact.phone);

  /** True once the problem is written down; otherwise says what is missing. */
  function ready() {
    if (problem.trim()) return true;
    setError('Say what’s wrong, even in a few words.');
    return false;
  }

  async function share() {
    if (!ready()) return;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Copied. Paste it into an email or a message.');
      }
    } catch (failure) {
      // Closing the share sheet isn't an error.
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) toast('That couldn’t be shared. Select the message and copy it instead.', { tone: 'error' });
    }
  }

  return (
    <Sheet title="Make a claim" onClose={onClose} leading={<SheetCancel />}>
      <FormGroup>
        <TextArea
          label="What’s wrong with it?"
          rows={3}
          value={problem}
          error={error}
          placeholder="Leaks at the bottom left when it drains"
          onChange={(e) => {
            setProblem(e.target.value);
            setError('');
          }}
        />
      </FormGroup>

      <Section title="Your message" foot={missing.length ? `Not saved in Homebase, and they may ask for it: ${missing.map((f) => f.label.toLowerCase()).join(', ')}.` : undefined}>
        <div className="group note-card">{text}</div>
      </Section>

      <div className="button-stack">
        {mail && (
          <a
            className="button is-primary is-block"
            href={`${mail}?subject=${encodeURIComponent(text.split('\n')[0])}&body=${encodeURIComponent(text)}`}
            onClick={(e) => {
              if (!ready()) e.preventDefault();
            }}
          >
            <Mail size={18} /> Email {contact.email}
          </a>
        )}
        <button type="button" className={`button is-block ${mail ? 'is-secondary' : 'is-primary'}`} onClick={share}>
          {'share' in navigator ? 'Share the message' : 'Copy the message'}
        </button>
        {call && (
          <a className="button is-secondary is-block" href={call}>
            <Phone size={18} /> Call {contact.phone}
          </a>
        )}
      </div>
    </Sheet>
  );
}
