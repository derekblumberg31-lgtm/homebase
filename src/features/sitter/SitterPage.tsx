import { useState } from 'react';
import { useData, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import { FormGroup, Switch, TextArea } from '../../ui/controls';
import { Group, Page, Row, Section } from '../../ui/layout';
import { Sheet, SheetCancel, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { emergencyLine } from '../safety/safety';
import { findSitterNote, SITTER_TITLE, sitterSections, sitterText, type SitterPart } from './sitter';

const PARTS: { part: SitterPart; label: string; missing: string; to?: string }[] = [
  { part: 'instructions', label: 'Your instructions', missing: 'Nothing written yet' },
  { part: 'address', label: 'Address', missing: 'Add your address', to: '/property/details' },
  { part: 'shutoffs', label: 'Shutoffs', missing: 'Save where they are', to: '/property/safety' },
  { part: 'contacts', label: 'Who to call', missing: 'Save a plumber or a neighbor with a phone number', to: '/property/safety' },
];

/** One page to hand a sitter or guest. The homeowner picks what goes on it. */
export function SitterPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const [left, setLeft] = useState<SitterPart[]>([]);
  const [editing, setEditing] = useState(false);
  const saved = sitterSections(data);
  const shown = saved.filter((s) => !left.includes(s.part));
  const name = data.property?.nickname || 'Our home';
  const emergency = emergencyLine(data);
  const note = findSitterNote(data.records);

  async function share() {
    const text = sitterText(name, emergency, shown);
    try {
      if (navigator.share) await navigator.share({ title: SITTER_TITLE, text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Copied. Paste it into a message.');
      }
    } catch (error) {
      // Closing the share sheet isn't an error.
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast('That couldn’t be shared. Try printing it.', { tone: 'error' });
    }
  }

  async function saveNote(text: string) {
    const now = new Date().toISOString();
    const notes = text.trim() || undefined;
    if (note) await store.put('records', { ...note, notes, updatedAt: now });
    else if (notes) {
      await store.put('records', { id: uid(), kind: 'note', title: SITTER_TITLE, notes, fileIds: [], createdAt: now, updatedAt: now });
      await store.log('record-added', 'Saved instructions for a house sitter', '/property/sitter');
    }
    setEditing(false);
    toast('Saved');
  }

  return (
    <Page title="House-sitter sheet" subtitle="What a sitter or guest needs, on one page." back={{ to: '/property', label: 'Property' }}>
      <div className="report-controls">
        <Section title="Include" foot="Anyone you give this to can read it, so tell them alarm codes in person.">
          <Group>
            {PARTS.map(({ part, label, missing, to }) =>
              saved.some((s) => s.part === part) ? (
                <div className="row" key={part}>
                  <span className="row-main">
                    <span className="row-title">{label}</span>
                  </span>
                  <Switch checked={!left.includes(part)} onChange={(on) => setLeft((l) => (on ? l.filter((p) => p !== part) : [...l, part]))} label={`Include ${label.toLowerCase()}`} />
                </div>
              ) : (
                <Row key={part} title={label} sub={missing} to={to} onClick={to ? undefined : () => setEditing(true)} chevron wrap />
              ),
            )}
            {note?.notes && <Row title="Edit instructions" tone="action" onClick={() => setEditing(true)} />}
          </Group>
        </Section>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => void share()} disabled={!shown.length}>
            Send as a message
          </button>
          <button type="button" className="button is-secondary is-block" onClick={() => window.print()} disabled={!shown.length}>
            Print or save as PDF
          </button>
        </div>
      </div>

      {shown.length > 0 && (
        <article className="report">
          <h2 className="report-name">{name}</h2>
          <p>{emergency}</p>
          {shown.map((section) => (
            <section key={section.part}>
              <h2>{section.title}</h2>
              {section.rows.map((row, i) => (
                <p key={i}>
                  {row.label && <strong>{row.label}: </strong>}
                  {row.value}
                </p>
              ))}
            </section>
          ))}
        </article>
      )}

      {editing && <NoteSheet initial={note?.notes ?? ''} onClose={() => setEditing(false)} onSave={saveNote} />}
    </Page>
  );
}

function NoteSheet({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (text: string) => Promise<void> }) {
  const saver = useSave();
  const [text, setText] = useState(initial);
  return (
    <Sheet
      title="Instructions"
      onClose={onClose}
      leading={<SheetCancel />}
      trailing={
        <button type="button" className="sheet-action is-strong" onClick={() => void saver.run(() => onSave(text))} aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>
          Save
        </button>
      }
    >
      <SaveFailed show={saver.failed} />
      <FormGroup>
        <TextArea
          label="What should they know?"
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'How to reach us\nTrash goes out Tuesday night\nWater the porch plants every other day'}
          hint="One thing per line. It’s kept as a note in Records."
          autoFocus
        />
      </FormGroup>
    </Sheet>
  );
}
