import type { Item, KeyCapture, KeyIdSource } from '../../data/types';
import { uid } from '../../data/ids';

/**
 * A typed facade over the key engine in public/engine/ (OpenCV outline finding, cut-profile matching,
 * Tesseract stamp reading, keyway identification). It came from KeyFinder and is loaded on demand, so
 * its ~20 MB stays off Homebase's first load.
 */

export interface Candidate {
  pts: number[];
  bbox: [number, number, number, number];
}

export interface Overlay {
  outline: [number, number][];
}

export interface Profile {
  ok: boolean;
  needsPick?: boolean;
  candidates?: Candidate[];
  canSelect?: boolean;
  error?: string;
  warnings?: string[];
  needsBetter?: boolean;
  silhouette: string;
  sig: number[];
  top: number[];
  bot: number[];
  ratio: number;
  headShape: string;
  headFeat: unknown;
  headCanvas: HTMLCanvasElement;
  headGrayCanvas?: HTMLCanvasElement;
  overlay?: Overlay;
  flippedOver?: boolean;
  debug?: Record<string, HTMLCanvasElement | undefined>;
}

export interface KeywayEntry {
  brand: string;
  keyway: string;
  type: string;
  blank?: string;
  alt?: string;
  notes?: string;
  restricted?: boolean;
  verify?: boolean;
  transponderLikely?: boolean;
}

export interface Identification {
  primary: KeywayEntry | null;
  alternatives: KeywayEntry[];
  suggestions?: KeywayEntry[];
  source: KeyIdSource;
  why?: string[];
  tokens: string[];
  flags: { dnd: boolean; transponder: boolean; restricted?: boolean };
  text: { bestText?: string; codes: { token: string }[]; brands: { token: string }[] };
}

/** The key shape the engine expects (KeyFinder's record). */
export interface EngineKey {
  id: string;
  label: string;
  notes?: string;
  brand?: string;
  keyway?: string;
  type?: string;
  blank?: string;
  flags?: { dnd?: boolean; transponder?: boolean };
  idSource?: KeyIdSource;
  ocrTokens?: string[];
  captures: KeyCapture[];
}

export interface MatchResult {
  key: EngineKey;
  score: number;
  capture: KeyCapture & { isTemplate?: boolean };
  cutDiff: number;
  photos: number;
}

interface EngineGlobals {
  Vision: { ready: boolean; init: () => Promise<void>; process: (photo: HTMLCanvasElement, sel?: unknown) => Profile };
  Matcher: {
    best: (capture: KeyCapture, keys: EngineKey[]) => { best: MatchResult | null; runnerUp: MatchResult | null };
    compare: (a: KeyCapture, b: KeyCapture) => { score: number };
    template: (key: EngineKey) => (KeyCapture & { isTemplate?: boolean }) | null;
  };
  Identify: {
    load: () => Promise<unknown>;
    find: (keyway: string) => KeywayEntry | null;
    entryFor: (key: Partial<EngineKey>) => KeywayEntry | null;
    entryName: (entry: KeywayEntry) => string;
    suggest: (input: { ocr: unknown; headShape: string; ratio: number; keys: EngineKey[] }) => Identification;
    readText: (ocr: unknown) => { codes: unknown[]; brands: unknown[] };
    table: KeywayEntry[];
  };
  OCR: {
    init: (onProgress?: (m: { status?: string; progress?: number }) => void) => Promise<unknown>;
    read: (canvas: HTMLCanvasElement, onProgress: (m: { status?: string; progress?: number }) => void, options: { alt?: HTMLCanvasElement; stopWhen?: (results: unknown) => boolean }) => Promise<unknown>;
  };
  SOURCE_LABEL: Record<KeyIdSource, string>;
  SOURCE_RANK: Record<KeyIdSource, number>;
  MATCH_THRESHOLD: number;
  POSSIBLE_THRESHOLD: number;
  CLOSE_CALL_CUT: number;
}

declare global {
  interface Window {
    __ENGINE_BASE__?: string;
    __KeyEngine?: EngineGlobals;
  }
}

/** Where the engine files live; the classic scripts read it from window.__ENGINE_BASE__ too. */
const ENGINE_BASE = `${import.meta.env.BASE_URL}engine/`;
window.__ENGINE_BASE__ = ENGINE_BASE;

const SCRIPTS = ['engine-config.js', 'vendor/tesseract.min.js', 'identify.js', 'vision.js', 'match.js', 'ocr.js', 'engine-export.js'];

const scriptLoads = new Map<string, Promise<void>>();

/**
 * Adds one engine script. Callers asking for the same file share one load, so none resolves before it has run.
 * A failed load removes its script tag and is forgotten, so asking again (after the connection is back) tries again.
 */
export function addEngineScript(src: string, async = false): Promise<void> {
  const existing = scriptLoads.get(src);
  if (existing) return existing;
  const load = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${ENGINE_BASE}${src}`;
    script.async = async;
    script.dataset.engine = src;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      scriptLoads.delete(src);
      reject(new Error('The key scanner didn’t download. Check your connection, then try again.'));
    };
    document.head.appendChild(script);
  });
  scriptLoads.set(src, load);
  return load;
}

let loading: Promise<EngineGlobals> | null = null;

/** Loads the engine once, ready to scan. After a failed download, asking again fetches only what is still missing. */
export function loadEngine(): Promise<EngineGlobals> {
  if (!loading) {
    loading = (async () => {
      // OpenCV is half the download, so it starts at once; a failure is reported where it's awaited.
      const opencv = addEngineScript('vendor/opencv.js', true);
      opencv.catch(() => {});
      for (const src of SCRIPTS) await addEngineScript(src);
      const engine = window.__KeyEngine;
      if (!engine) throw new Error('The key scanner didn’t start. Reload and try again.');
      await opencv;
      await Promise.all([engine.Identify.load(), engine.Vision.init()]);
      return engine;
    })().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

// ---------- conversions between Homebase items and engine keys ----------

export function toEngineKey(item: Item): EngineKey {
  const key = item.key;
  return {
    id: item.id,
    label: item.name,
    notes: item.notes,
    brand: item.brand,
    keyway: key?.keyway,
    type: key?.type,
    blank: key?.blank,
    flags: key?.flags,
    idSource: key?.idSource,
    ocrTokens: key?.ocrTokens ?? [],
    captures: key?.captures ?? [],
  };
}

const r3 = (a: number[]) => a.map((v) => Math.round(v * 1000) / 1000);

export function scaledCanvas(src: CanvasImageSource & { width: number; height: number }, max: number, sw = src.width, sh = src.height): HTMLCanvasElement {
  const s = Math.min(1, max / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * s));
  canvas.height = Math.max(1, Math.round(sh * s));
  canvas.getContext('2d')!.drawImage(src, 0, 0, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export const WORK_MAX = 1600;
export const PHOTO_MAX = 640;
export const TARGET_CAPTURES = 3;
export const KEY_TYPES = ['house', 'padlock', 'mailbox', 'car', 'high security', 'other'];

/** Raise this whenever public/engine/vision.js measures the same photo differently: photos from an older version no longer line up with new ones. */
const SCAN_VERSION = 2;

const measurements = (prof: Profile) => ({
  silhouette: prof.silhouette,
  sig: r3(prof.sig),
  top: r3(prof.top),
  bot: r3(prof.bot),
  ratio: Math.round(prof.ratio * 1000) / 1000,
  headShape: prof.headShape,
  headFeat: prof.headFeat,
  scan: SCAN_VERSION,
});

export function makeCapture(photo: HTMLCanvasElement, prof: Profile, ident: Identification): KeyCapture {
  return {
    id: uid(),
    at: new Date().toISOString(),
    photo: scaledCanvas(photo, PHOTO_MAX).toDataURL('image/jpeg', 0.75),
    ...measurements(prof),
    ocrText: ident.text.bestText || '',
    ocrTokens: ident.tokens,
  };
}

export const isOutdated = (capture: KeyCapture) => capture.scan !== SCAN_VERSION;

/** Measures a key's older photos again. `measure` finds the key in a saved photo; one it can't read keeps its numbers and isn't tried again. */
export async function remeasure(item: Item, measure: (photo: string) => Promise<Profile>): Promise<Item> {
  const captures: KeyCapture[] = [];
  for (const capture of item.key!.captures) {
    const prof = isOutdated(capture) ? await measure(capture.photo).catch(() => null) : null;
    captures.push({ ...capture, ...(prof?.ok ? measurements(prof) : { scan: SCAN_VERSION }) });
  }
  return { ...item, key: { ...item.key!, captures } };
}

/** Adds a photo to a saved key. One that doesn't line up with the others may show a different key, so nothing read from its stamp is taken over. */
export function addPhoto(item: Item, capture: KeyCapture, ident: Identification, engine: Pick<EngineGlobals, 'Matcher' | 'POSSIBLE_THRESHOLD' | 'SOURCE_RANK'>): { item: Item; upgraded: boolean; low: boolean } {
  const before = item.key!.captures;
  const low = before.length > 0 && Math.max(...before.map((c) => engine.Matcher.compare(capture, c).score)) < engine.POSSIBLE_THRESHOLD;
  const added: Item = { ...item, key: { ...item.key!, captures: [...before, capture] } };
  return { low, ...(low ? { item: added, upgraded: false } : mergeIdent(added, ident, engine.SOURCE_RANK)) };
}

/** Apply a better automatic identification to a key the homeowner hasn't confirmed. */
export function mergeIdent(item: Item, ident: Identification, rank: Record<KeyIdSource, number>): { item: Item; upgraded: boolean } {
  const key = item.key!;
  let next = { ...item, key: { ...key, flags: { ...key.flags } } };
  let upgraded = false;
  if (key.idSource !== 'user' && ident.primary && (rank[ident.source] ?? 0) > (rank[key.idSource] ?? 0)) {
    next = {
      ...next,
      brand: ident.primary.brand || undefined,
      key: { ...next.key, keyway: ident.primary.keyway || undefined, type: ident.primary.type || undefined, blank: ident.primary.blank || undefined, idSource: ident.source },
    };
    upgraded = true;
  }
  next.key.flags.dnd = Boolean(next.key.flags.dnd || ident.flags.dnd);
  next.key.flags.transponder = Boolean(next.key.flags.transponder || ident.flags.transponder);
  next.key.ocrTokens = [...new Set([...(next.key.ocrTokens ?? []), ...ident.tokens])];
  return { item: next, upgraded };
}

export async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    return await urlToCanvas(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function urlToCanvas(url: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return scaledCanvas(img, WORK_MAX, img.naturalWidth, img.naturalHeight);
}
