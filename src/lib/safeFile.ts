/**
 * Opening a stored attachment safely. A `blob:` URL belongs to Homebase's own origin, so a file typed `text/html` or
 * `image/svg+xml` that is navigated to would run its script with access to the sign-in token and every saved record.
 * The type of a stored file is only a label (a restored or synced backup can say anything), so every place that opens or
 * shows a stored file goes through this one module: only a short list of inert types is ever opened, everything else is
 * handed over as a download and never navigated to.
 */

/** Types a browser shows without running anything from the file. */
const OPENABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/pdf']);
/** The openable types that are pictures, so they can also sit inline in a page as an <img>. */
const INLINE_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);

/** The media type alone: no parameters (`; charset=utf-8`), no stray spaces, lower case. Empty when there is none. */
export function baseType(type: string | undefined | null): string {
  return String(type ?? '').split(';')[0].trim().toLowerCase();
}

/** True when a file of this type may be opened in a tab. */
export function isOpenableType(type: string | undefined | null): boolean {
  return OPENABLE.has(baseType(type));
}

/** True when a file of this type may be shown inline as a picture. SVG never is: it is a document that can carry script. */
export function isInlineImageType(type: string | undefined | null): boolean {
  return INLINE_IMAGE.has(baseType(type));
}

/** A name that is safe to give a download: no path pieces or control characters, never empty. */
export function safeFileName(name: string | undefined | null): string {
  const cleaned = String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return cleaned || 'file';
}

export type OpenPlan = { mode: 'open'; blob: Blob; name: string } | { mode: 'download'; blob: Blob; name: string };

/** Decides what happens to a stored file. The blob is re-wrapped with a type this module chose, never the stored one. */
export function planOpen(file: { name: string; data: Blob }): OpenPlan {
  const type = baseType(file.data.type);
  const name = safeFileName(file.name);
  if (OPENABLE.has(type)) return { mode: 'open', blob: new Blob([file.data], { type }), name };
  return { mode: 'download', blob: new Blob([file.data], { type: 'application/octet-stream' }), name };
}

export interface OpenDeps {
  createUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
  openTab: (url: string) => void;
  download: (url: string, name: string) => void;
  later: (fn: () => void, ms: number) => void;
}

const browserDeps = (): OpenDeps => ({
  createUrl: (blob) => URL.createObjectURL(blob),
  revokeUrl: (url) => URL.revokeObjectURL(url),
  openTab: (url) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  download: (url, name) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  },
  later: (fn, ms) => {
    window.setTimeout(fn, ms);
  },
});

/** Opens a stored file in a tab when its type is on the list, otherwise saves it to the device. Returns which one happened. */
export function openStoredFile(file: { name: string; data: Blob }, deps: OpenDeps = browserDeps()): 'open' | 'download' {
  const plan = planOpen(file);
  const url = deps.createUrl(plan.blob);
  if (plan.mode === 'open') deps.openTab(url);
  else deps.download(url, plan.name);
  deps.later(() => deps.revokeUrl(url), plan.mode === 'open' ? 60_000 : 1000);
  return plan.mode;
}

/**
 * A URL to show a stored file as a picture in an <img>, or undefined when its type isn't a plain picture (SVG, HTML, unknown).
 * The blob is re-wrapped with the checked type. Revoke the URL when done.
 */
export function createImageUrl(file: { data: Blob }): string | undefined {
  if (!isInlineImageType(file.data.type)) return undefined;
  return URL.createObjectURL(new Blob([file.data], { type: baseType(file.data.type) }));
}
