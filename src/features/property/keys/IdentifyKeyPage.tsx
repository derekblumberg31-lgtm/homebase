import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useData, useStore } from '../../../data/DataProvider';
import { uid } from '../../../data/ids';
import type { Item, KeyCapture } from '../../../data/types';
import {
  addPhoto,
  fileToCanvas,
  isOutdated,
  loadEngine,
  makeCapture,
  mergeIdent,
  remeasure,
  scaledCanvas,
  TARGET_CAPTURES,
  toEngineKey,
  urlToCanvas,
  WORK_MAX,
  type Candidate,
  type Identification,
  type KeywayEntry,
  type MatchResult,
  type Profile,
} from '../../../engine/keys/engine';
import { keyCode, keyFlags, keyKind, keywayEntry, SOURCE_LABEL, whereToCut } from '../../../engine/keys/keyInfo';
import { FormGroup, TextArea, TextField } from '../../../ui/controls';
import { Group, Notice, Page, Row, Section } from '../../../ui/layout';
import { useToast } from '../../../ui/overlays';
import { SaveFailed, useSave } from '../../../ui/save';
import { useKeyways } from './CodeTag';
import { KeyDetailsSheet, type KeyDetailsValue } from './KeyDetailsSheet';
import { KeyFlagNotices } from './KeyFlagNotices';
import { PhotoCanvas, type Box } from './PhotoCanvas';
import { ReplacementCard } from './ReplacementCard';

type Engine = Awaited<ReturnType<typeof loadEngine>>;

interface Scan {
  photo: HTMLCanvasElement;
  prof: Profile;
  capture: KeyCapture;
  match: { best: MatchResult | null; runnerUp: MatchResult | null };
  ident: Identification;
  ocrPending: boolean;
  choice: (Partial<KeywayEntry> & { flags?: { dnd?: boolean; transponder?: boolean } }) | null;
  forceNew: boolean;
}

type Screen =
  | { kind: 'idle' }
  | { kind: 'working'; photo: HTMLCanvasElement; text: string }
  | { kind: 'pick'; photo: HTMLCanvasElement; candidates: Candidate[]; message?: string }
  | { kind: 'problem'; photo: HTMLCanvasElement; prof: Profile }
  | { kind: 'result' }
  | { kind: 'enrolled'; itemId: string; captureId: string; n: number; low: boolean; done: boolean; upgraded: boolean; warnings: string[] }
  | { kind: 'done'; title: string; text: string; more: boolean; keyId: string }
  | { kind: 'error'; message: string; photo: HTMLCanvasElement };

/** Scan a key: photo in, "which key is this, and what blank do I ask for" out. */
export default function IdentifyKeyPage() {
  const data = useData();
  const store = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const rows = useKeyways();
  const [params, setParams] = useSearchParams();
  const enrollId = params.get('enroll');
  const enrollItem = data.items.find((i) => i.id === enrollId && i.kind === 'key');

  const [engine, setEngine] = useState<Engine | null>(null);
  const [engineError, setEngineError] = useState('');
  const [screen, setScreen] = useState<Screen>({ kind: 'idle' });
  const [scan, setScan] = useState<Scan | null>(null);
  const [wantsCamera, setWantsCamera] = useState(false);
  const [camera, setCamera] = useState<'off' | 'on' | 'blocked'>('off');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [nameError, setNameError] = useState('');
  const { saving, failed, run } = useSave();
  const video = useRef<HTMLVideoElement>(null);
  const ocrDone = useRef<Promise<void> | null>(null);
  /** The stamp reading finishes after the result shows; saving waits for it and reads it here. */
  const latestIdent = useRef<Identification | null>(null);
  const busy = useRef(false);
  const keys = useMemo(() => data.items.filter((i) => i.kind === 'key'), [data.items]);

  async function load() {
    setEngineError('');
    const e = await loadEngine();
    setEngine(e);
    void e.OCR.init().catch(() => {}); // Warms up the stamp reader. A scan works without it.
    return e;
  }
  const preload = () => void load().catch((err: Error) => setEngineError(err.message));
  useEffect(preload, []);

  // Each step replaces the last, so it starts from the top like a new page.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) return void (firstStep.current = false);
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [screen.kind, scan?.forceNew]);

  // The live camera starts on a tap, or by itself once it's allowed. It stops as soon as another step shows.
  useEffect(() => {
    void navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((p) => p.state === 'granted' && setWantsCamera(true))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (screen.kind !== 'idle' || !wantsCamera) return;
    let live = true;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (!live) return stop();
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setCamera('on');
      } catch {
        if (live) setCamera('blocked');
      }
    })();
    return () => {
      live = false;
      stop();
      setCamera('off');
    };
  }, [screen.kind, wantsCamera]);

  /** Lets the screen draw first: the next step holds it for a second or more. */
  const drawn = () => new Promise((r) => setTimeout(r, 120));

  /** The saved keys, ready to compare with a new photo. The first scan after a scanner update measures their older photos again. */
  async function readyKeys(e: Engine, photo: HTMLCanvasElement): Promise<Item[]> {
    const old = keys.flatMap((k) => k.key?.captures ?? []).filter(isOutdated).length;
    if (!old) return keys;
    let n = 0;
    const measure = async (saved: string) => {
      setScreen({ kind: 'working', photo, text: `Updating your saved key photos, ${++n} of ${old}. This happens once.` });
      const canvas = await urlToCanvas(saved);
      await drawn();
      return e.Vision.process(canvas);
    };
    const ready: Item[] = [];
    for (const item of keys) {
      const next = item.key?.captures.some(isOutdated) ? await remeasure(item, measure) : item;
      if (next !== item) await store.put('items', next).catch(() => {}); // Not saved: this scan still uses it, and the next one tries again.
      ready.push(next);
    }
    return ready;
  }

  async function analyze(photo: HTMLCanvasElement, sel: { candidate?: Candidate; box?: Box } | null = null) {
    if (busy.current) return;
    busy.current = true;
    try {
      setScreen({ kind: 'working', photo, text: engine ? 'Finding the key. This can take a few seconds.' : 'Getting the scanner ready. The first time takes a little longer.' });
      const e = engine ?? (await load());
      setScreen({ kind: 'working', photo, text: 'Finding the key. This can take a few seconds.' });
      await drawn();
      const prof = e.Vision.process(photo, sel);
      if (prof.needsPick) return setScreen({ kind: 'pick', photo, candidates: prof.candidates ?? [], message: prof.error });
      if (!prof.ok) return setScreen({ kind: 'problem', photo, prof });

      const ready = await readyKeys(e, photo);
      const known = ready.map(toEngineKey);
      const enrolling = ready.find((k) => k.id === enrollId);
      const identify = (ocr: unknown) => e.Identify.suggest({ ocr, headShape: prof.headShape, ratio: prof.ratio, keys: known });
      const runOcr = async (onStep: (t: string) => void) => {
        try {
          return await e.OCR.read(prof.headCanvas, (m) => {
            if (m?.status && typeof m.progress === 'number' && m.progress < 1 && !/recogniz/.test(m.status)) onStep(`Preparing the text reader… ${Math.round(m.progress * 100)}%`);
          }, {
            alt: prof.headGrayCanvas,
            stopWhen: (res) => {
              const t = e.Identify.readText({ results: res });
              return t.codes.length > 0 || (t.brands.length > 0 && (res as unknown[]).length >= 4);
            },
          });
        } catch (err) {
          return { error: (err as Error).message, results: [] };
        }
      };

      if (enrolling?.key) {
        setScreen({ kind: 'working', photo, text: 'Reading the stamp…' });
        const ocr = await runOcr((t) => setScreen({ kind: 'working', photo, text: t }));
        const ident = identify(ocr);
        const capture = makeCapture(photo, prof, ident);
        const { item: merged, upgraded, low } = addPhoto(enrolling, capture, ident, e);
        await store.put('items', { ...merged, updatedAt: new Date().toISOString() });
        const n = merged.key!.captures.length;
        const target = Number(params.get('target')) || TARGET_CAPTURES;
        setScreen({ kind: 'enrolled', itemId: merged.id, captureId: capture.id, n, low, done: n >= target, upgraded, warnings: prof.warnings ?? [] });
        return;
      }

      const capture = makeCapture(photo, prof, identify(null));
      const match = e.Matcher.best(capture, known);
      const next: Scan = { photo, prof, capture, match, ident: identify(null), ocrPending: true, choice: null, forceNew: false };
      latestIdent.current = next.ident;
      setScan(next);
      setName('');
      setNotes('');
      setScreen({ kind: 'result' });
      ocrDone.current = (async () => {
        const ocr = await runOcr(() => {});
        const ident = identify(ocr);
        capture.ocrText = ident.text.bestText || '';
        capture.ocrTokens = ident.tokens;
        latestIdent.current = ident;
        setScan((s) => (s && s.capture === capture ? { ...s, ident, ocrPending: false } : s));
      })();
    } catch (err) {
      setScreen({ kind: 'error', message: (err as Error).message || 'That photo couldn’t be read. Try another one.', photo });
    } finally {
      busy.current = false;
    }
  }

  function capture() {
    const v = video.current;
    if (!v?.videoWidth) return;
    void analyze(scaledCanvas(v, WORK_MAX, v.videoWidth, v.videoHeight));
  }

  async function fromFile(file: File | undefined) {
    if (!file) return;
    try {
      void analyze(await fileToCanvas(file));
    } catch {
      toast('That photo couldn’t be opened. Try a JPEG or PNG.', { tone: 'error' });
    }
  }

  const best = scan?.match.best ?? null;
  const threshold = engine?.MATCH_THRESHOLD ?? 72;
  const possibleAt = engine?.POSSIBLE_THRESHOLD ?? 55;
  const hit = scan && !scan.forceNew && best && best.score >= threshold ? best : null;
  const maybe = scan && !scan.forceNew && !hit && best && best.score >= possibleAt ? best : null;
  const matchedItem = (m: MatchResult | null) => (m ? keys.find((k) => k.id === m.key.id) ?? null : null);

  function saveNewKey() {
    if (!scan) return;
    if (!name.trim()) return setNameError('Give the key a name, like Front door.');
    void run(async () => {
      await ocrDone.current;
      const ident = latestIdent.current ?? scan.ident;
      const p = scan.choice ?? ident.primary ?? {};
      const now = new Date().toISOString();
      const item: Item = {
        id: uid(),
        kind: 'key',
        name: name.trim(),
        notes: notes.trim() || undefined,
        brand: p.brand || undefined,
        photos: [],
        key: {
          keyway: p.keyway || undefined,
          type: p.type || undefined,
          blank: p.blank || undefined,
          flags: { dnd: Boolean(scan.choice?.flags?.dnd || ident.flags.dnd), transponder: Boolean(scan.choice?.flags?.transponder || ident.flags.transponder) },
          idSource: scan.choice ? 'user' : p.brand || p.keyway || p.type ? ident.source : 'unknown',
          ocrTokens: scan.capture.ocrTokens ?? [],
          captures: [scan.capture],
        },
        createdAt: now,
        updatedAt: now,
      };
      await store.put('items', item);
      await store.log('key-added', `Saved key: ${item.name}`, `/property/keys/${item.id}`);
      setParams({ enroll: item.id }, { replace: true });
      setScreen({
        kind: 'done',
        title: `Saved “${item.name}”`,
        text: `Take ${TARGET_CAPTURES - 1} more photos of it now, turning the key a little each time. Homebase will recognize it much more reliably.`,
        more: true,
        keyId: item.id,
      });
    });
  }

  function addToKey(m: MatchResult) {
    const item = matchedItem(m);
    if (!scan || !engine || !item?.key) return;
    const key = item.key;
    void run(async () => {
      await ocrDone.current;
      const withCapture: Item = { ...item, key: { ...key, captures: [...key.captures, scan.capture] } };
      let { item: merged, upgraded } = mergeIdent(withCapture, latestIdent.current ?? scan.ident, engine.SOURCE_RANK);
      if (scan.choice) {
        merged = { ...merged, brand: scan.choice.brand, key: { ...merged.key!, keyway: scan.choice.keyway, type: scan.choice.type, blank: scan.choice.blank, idSource: 'user' } };
      }
      await store.put('items', { ...merged, updatedAt: new Date().toISOString() });
      setScreen({
        kind: 'done',
        title: `Added to “${item.name}”`,
        text: `It now has ${merged.key!.captures.length} photos.${upgraded ? ' Homebase also read its brand from the stamp.' : ''}`,
        more: false,
        keyId: item.id,
      });
    });
  }

  function undoEnrolled(itemId: string, captureId: string) {
    const item = data.items.find((i) => i.id === itemId);
    if (!item?.key) return;
    const key = item.key;
    void run(async () => {
      await store.put('items', { ...item, key: { ...key, captures: key.captures.filter((c) => c.id !== captureId) } });
      setScreen({ kind: 'idle' });
    });
  }

  function restart(keepEnroll = true) {
    if (!keepEnroll && enrollId) setParams({}, { replace: true });
    setScan(null);
    setScreen({ kind: 'idle' });
  }

  // ---------- screens ----------

  const back = { to: enrollItem ? `/property/keys/${enrollItem.id}` : '/property/keys', label: enrollItem ? enrollItem.name : 'Keys and Locks' };

  const saveFailed = failed && (
    <div className="section">
      <SaveFailed show />
    </div>
  );
  const photoInput = (label: string, className: string, native = false) => (
    <label className={className}>
      {label}
      <input type="file" accept="image/*" capture={native ? 'environment' : undefined} hidden onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );

  if (screen.kind === 'idle') {
    return (
      <Page
        title={enrollItem ? `Photo ${(enrollItem.key?.captures.length ?? 0) + 1} of “${enrollItem.name}”` : 'Scan a key'}
        subtitle={enrollItem ? 'Turn the key a little from the last photo.' : 'Find out which key it is, and what to ask for when you need a copy.'}
        back={back}
      >
        {engineError && (
          <div className="section">
            <Notice tone="error">
              {engineError}{' '}
              <button type="button" className="link-button" onClick={preload}>
                Try again
              </button>
            </Notice>
          </div>
        )}
        <div className={`section viewfinder ${camera === 'on' ? '' : 'is-hidden'}`}>
          <video ref={video} playsInline muted autoPlay />
          <p className="viewfinder-hint">Fill the frame with the key</p>
        </div>
        {camera === 'on' ? (
          <div className="button-stack">
            <button type="button" className="shutter" aria-label="Take photo" onClick={capture}>
              <span />
            </button>
            {photoInput('Choose a photo', 'button is-quiet')}
          </div>
        ) : (
          <>
            {!enrollItem && <Section>
              <Group>
                <Row title="Lay it flat, off the ring" sub="On a plain surface, out of glare" wrap />
                <Row title="Use a surface that stands out" sub="For a silver key, something dark or colorful. White paper is hard to read." wrap />
                <Row title="Fill the photo with the key" sub="From straight above, with the whole key in view" wrap />
              </Group>
            </Section>}
            {camera === 'blocked' && (
              <div className="section">
                <Notice>Homebase can’t open the camera here. Use your camera app, or choose a photo.</Notice>
              </div>
            )}
            <div className="button-stack">
              {camera === 'blocked' ? (
                photoInput('Take photo', 'button is-primary is-block', true)
              ) : (
                <button type="button" className="button is-primary is-block" onClick={() => setWantsCamera(true)}>
                  Open the camera
                </button>
              )}
              {photoInput('Choose a photo', 'button is-quiet')}
            </div>
          </>
        )}
      </Page>
    );
  }

  if (screen.kind === 'working') {
    return (
      <Page title="Scan a key" back={back}>
        <div className="section">
          <PhotoCanvas photo={screen.photo} busy label="Your photo, being checked" />
          <p className="key-step" role="status">
            {screen.text}
          </p>
        </div>
      </Page>
    );
  }

  if (screen.kind === 'pick') {
    return (
      <Page title={screen.candidates.length > 1 ? 'Which one is the key?' : 'Help find the key'} back={back}>
        <p className="page-sub">
          {screen.message} {screen.candidates.length ? 'Tap the key, or drag a box around it.' : 'Drag a box around the key.'}
        </p>
        <div className="section">
          <PhotoCanvas
            photo={screen.photo}
            candidates={screen.candidates}
            label="Tap the key or drag a box around it"
            onPick={(selection) => (selection ? void analyze(screen.photo, selection) : toast(screen.candidates.length ? 'Tap inside an outline, or drag a box.' : 'Drag a box around the whole key.'))}
          />
        </div>
        <div className="button-stack">
          <button type="button" className="button is-secondary is-block" onClick={() => restart()}>
            Retake photo
          </button>
        </div>
      </Page>
    );
  }

  if (screen.kind === 'problem') {
    return (
      <Page title="That photo didn’t work" back={back}>
        <p className="page-sub">{screen.prof.error}</p>
        <div className="section">
          <PhotoCanvas photo={screen.photo} label="Your photo" />
        </div>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => restart()}>
            Retake photo
          </button>
          {screen.prof.canSelect && (
            <button type="button" className="button is-quiet" onClick={() => setScreen({ kind: 'pick', photo: screen.photo, candidates: [] })}>
              Select the key myself
            </button>
          )}
        </div>
      </Page>
    );
  }

  if (screen.kind === 'error') {
    return (
      <Page title="That didn’t work" back={back}>
        <div className="section">
          <Notice tone="error">{screen.message}</Notice>
        </div>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => void analyze(screen.photo)}>
            Try again
          </button>
          <button type="button" className="button is-quiet" onClick={() => restart()}>
            Take another photo
          </button>
        </div>
      </Page>
    );
  }

  if (screen.kind === 'enrolled') {
    const { low } = screen;
    return (
      <Page title={low ? 'That photo looks different' : `Photo ${screen.n} saved`} back={back}>
        <p className="page-sub">
          {low
            ? 'It doesn’t line up with your earlier photos of this key. Retake it from straight above, with the whole key in view.'
            : screen.done
              ? 'That’s enough. Scan this key any time to check which one it is.'
              : `${TARGET_CAPTURES - screen.n} more to go.`}
          {!low && screen.upgraded ? ' Homebase also read its brand from the stamp.' : ''}
        </p>
        {low && screen.warnings.length > 0 && <div className="section stack-16">{screen.warnings.map((w) => <Notice key={w}>{w}</Notice>)}</div>}
        {saveFailed}
        <div className="button-stack">
          {low && (
            <button type="button" className="button is-primary is-block" disabled={saving} onClick={() => undoEnrolled(screen.itemId, screen.captureId)}>
              Retake this photo
            </button>
          )}
          {screen.done ? (
            <button type="button" className={`button ${low ? 'is-quiet' : 'is-primary is-block'}`} disabled={saving} onClick={() => navigate(`/property/keys/${screen.itemId}`, { replace: true })}>
              {low ? 'Keep it' : 'Done'}
            </button>
          ) : (
            <button type="button" className={`button ${low ? 'is-quiet' : 'is-primary is-block'}`} disabled={saving} onClick={() => restart()}>
              {low ? 'Keep it' : `Take photo ${screen.n + 1}`}
            </button>
          )}
        </div>
      </Page>
    );
  }

  if (screen.kind === 'done') {
    return (
      <Page title={screen.title} subtitle={screen.text} back={{ to: '/property/keys', label: 'Keys and Locks' }}>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => restart(screen.more)}>
            {screen.more ? 'Take photo 2' : 'Scan another key'}
          </button>
          <Link className="button is-quiet" to={`/property/keys/${screen.keyId}`} replace>
            Open the key
          </Link>
        </div>
      </Page>
    );
  }

  // ---------- result ----------
  if (!scan) return null;
  const { prof, ident } = scan;
  const warnings = prof.warnings ?? [];

  // A poor photo that matches nothing says little: it may well be a key they've already saved.
  if (!hit && !maybe && !scan.forceNew && prof.needsBetter) {
    return (
      <Page title="That photo isn’t clear enough" back={back}>
        <div className="section stack-16">
          {warnings.map((w) => <Notice key={w}>{w}</Notice>)}
          <PhotoCanvas photo={scan.photo} overlay={prof.overlay} label="Your photo with the key outlined" />
        </div>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => restart()}>
            Retake photo
          </button>
          <button type="button" className="button is-quiet" onClick={() => setScreen({ kind: 'pick', photo: scan.photo, candidates: [] })}>
            Select the key myself
          </button>
          <button type="button" className="button is-quiet" onClick={() => setScan({ ...scan, forceNew: true })}>
            Use it anyway
          </button>
        </div>
      </Page>
    );
  }

  const outlines = (m: MatchResult) => {
    const saved = m.capture.silhouette || m.key.captures[0]?.silhouette;
    return (
      <div className="section silhouettes">
        <figure>
          <img src={scan.capture.silhouette} alt="" />
          <figcaption>This photo</figcaption>
        </figure>
        {saved && (
          <figure>
            <img src={saved} alt="" />
            <figcaption>{m.key.label}</figcaption>
          </figure>
        )}
      </div>
    );
  };

  if (maybe) {
    return (
      <Page title={`Is this “${maybe.key.label}”?`} subtitle="It looks close, but this photo can’t settle it. Compare the cuts." back={back}>
        {outlines(maybe)}
        {warnings.length > 0 && <div className="section stack-16">{warnings.map((w) => <Notice key={w}>{w}</Notice>)}</div>}
        {saveFailed}
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" disabled={saving} onClick={() => addToKey(maybe)}>
            {saving ? 'Saving…' : 'Yes, that’s it'}
          </button>
          <button type="button" className="button is-secondary is-block" disabled={saving} onClick={() => restart()}>
            Retake from straight above
          </button>
          <button type="button" className="button is-quiet" disabled={saving} onClick={() => setScan({ ...scan, forceNew: true })}>
            No, it’s a different key
          </button>
          <p className="section-foot">Saying yes adds this photo to the key, so Homebase knows it from this angle next time.</p>
        </div>
      </Page>
    );
  }

  const item = matchedItem(hit);
  if (hit && item) {
    const entry = keywayEntry(item, rows);
    const closeCall = hit.cutDiff > (engine?.CLOSE_CALL_CUT ?? 0.028);
    return (
      <Page title={item.name} subtitle={[closeCall ? 'Very close to the key you saved.' : 'Matches the key you saved.', item.notes].filter(Boolean).join(' ')} back={back}>
        {closeCall ? (
          <>
            <div className="section">
              <Notice>
                One cut is a little different. It may be a worn copy, or another key that looks almost the same. Try it in the lock to be sure.
              </Notice>
            </div>
            {outlines(hit)}
          </>
        ) : (
          <div className="section">
            <PhotoCanvas photo={scan.photo} overlay={prof.overlay} label="Your photo with the key outlined" />
          </div>
        )}
        <Section title="To get a copy">
          <ReplacementCard
            code={keyCode(item, entry)}
            name={item.brand || keyKind(item)}
            line={[item.brand ? keyKind(item) : null, entry?.alt].filter(Boolean).join(' · ')}
            source={item.key?.idSource && item.key.idSource !== 'unknown' ? SOURCE_LABEL[item.key.idSource] : undefined}
            notes={entry?.notes}
            verify={entry?.verify}
          >
            <p className="replacement-note">{whereToCut(item.key?.type)}</p>
          </ReplacementCard>
        </Section>
        <KeyFlagNotices flags={keyFlags(item, entry)} />
        {saveFailed}
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" disabled={saving} onClick={() => restart(false)}>
            Scan another key
          </button>
          <button type="button" className="button is-secondary is-block" disabled={saving} onClick={() => addToKey(hit)}>
            {saving ? 'Saving…' : 'Add this photo to the key'}
          </button>
          <button type="button" className="button is-quiet" disabled={saving} onClick={() => setScan({ ...scan, forceNew: true })}>
            It’s a different key
          </button>
        </div>
      </Page>
    );
  }

  const choices = ident.primary ? [ident.primary, ...ident.alternatives] : ident.suggestions ?? [];
  const info = scan.choice ?? ident.primary;
  const alts = ident.source === 'text' ? [] : choices;
  const kind = info?.type && `${info.type[0].toUpperCase()}${info.type.slice(1)} key`;
  return (
    <Page title="New key" subtitle={keys.length > 0 && !scan.forceNew ? 'It doesn’t match any key you’ve saved.' : undefined} back={back}>
      <div className="section stack-16">
        <PhotoCanvas photo={scan.photo} overlay={prof.overlay} label="Your photo with the key outlined" />
        {warnings.map((w) => <Notice key={w}>{w}</Notice>)}
      </div>

      <Section title="Save this key">
        <FormGroup>
          <TextField label="Name" value={name} onChange={(e) => { setName(e.target.value); setNameError(''); }} placeholder="Front door" error={nameError} autoComplete="off" />
          <TextArea label="What it opens" optional value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Which lock, who has copies" />
        </FormGroup>
        {saveFailed}
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" disabled={saving} onClick={saveNewKey}>
            {!saving ? 'Save key' : scan.ocrPending ? 'Reading the stamp…' : 'Saving…'}
          </button>
        </div>
      </Section>

      <Section title="To get a copy">
        {scan.ocrPending && !scan.choice ? (
          <div className="group replacement">
            <p className="key-step" role="status">Reading the stamp on the head…</p>
          </div>
        ) : (
          <ReplacementCard
            code={info?.keyway || info?.blank || ''}
            name={info ? info.brand || kind || 'Key' : 'Not identified'}
            line={info ? [info.brand && kind, info.blank && info.blank !== info.keyway ? `Blank ${info.blank}` : null, info.alt].filter(Boolean).join(' · ') : undefined}
            source={scan.choice ? SOURCE_LABEL.user : ident.source !== 'unknown' ? SOURCE_LABEL[ident.source] : undefined}
            notes={info?.notes}
          >
            {alts.length > 0 && <p className="replacement-note">{ident.primary ? 'Not right? Choose the closest:' : 'Is it one of these?'}</p>}
            <div className="chips" role="group" aria-label="Possible keys">
              {alts.map((c, i) => (
                <button key={`${c.brand}-${c.keyway}-${i}`} type="button" className="chip" aria-pressed={Boolean(scan.choice && scan.choice.keyway === c.keyway && scan.choice.brand === c.brand)} onClick={() => setScan({ ...scan, choice: { brand: c.brand, keyway: c.keyway, type: c.type, blank: c.blank } })}>
                  {[c.brand, c.keyway].filter(Boolean).join(' ')}
                </button>
              ))}
              <button type="button" className="chip" onClick={() => setDetailsOpen(true)}>
                {alts.length > 0 ? 'Other…' : info ? 'Not right? Enter details' : 'Enter brand and keyway'}
              </button>
            </div>
          </ReplacementCard>
        )}
      </Section>
      <KeyFlagNotices flags={ident.flags} />

      <div className="button-stack">
        <button type="button" className="button is-quiet" disabled={saving} onClick={() => restart(false)}>
          Scan another key
        </button>
      </div>

      {detailsOpen && (
        <KeyDetailsSheet
          title="Key details"
          withName={false}
          rows={rows}
          value={{ ...(scan.choice ?? ident.primary ?? {}), dnd: ident.flags.dnd, transponder: ident.flags.transponder }}
          onClose={() => setDetailsOpen(false)}
          onSave={(v: KeyDetailsValue) => {
            setScan({ ...scan, choice: { brand: v.brand, keyway: v.keyway, type: v.type, blank: v.blank, flags: { dnd: v.dnd, transponder: v.transponder } } });
            setDetailsOpen(false);
          }}
        />
      )}
    </Page>
  );
}
