import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Item, KeyCapture } from '../../data/types';
import type { Identification, Profile } from './engine';

/** A stand-in for a script tag: the test fires its load or error by hand. */
interface FakeScript {
  src: string;
  async: boolean;
  dataset: Record<string, string>;
  onload?: () => void;
  onerror?: () => void;
  remove: () => void;
}

let tags: FakeScript[] = [];
let addEngineScript: (src: string, async?: boolean) => Promise<void>;
let remeasure: typeof import('./engine').remeasure;
let addPhoto: typeof import('./engine').addPhoto;
const tagsFor = (src: string) => tags.filter((t) => t.dataset.engine === src);

beforeAll(async () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', {
    createElement: () => {
      const tag: FakeScript = { src: '', async: false, dataset: {}, remove: () => (tags = tags.filter((t) => t !== tag)) };
      return tag;
    },
    head: { appendChild: (t: FakeScript) => void tags.push(t) },
  });
  ({ addEngineScript, remeasure, addPhoto } = await import('./engine'));
});
afterEach(() => (tags = []));

describe('addEngineScript', () => {
  it('S4: a failed load removes its tag and can be tried again without reloading', async () => {
    const first = addEngineScript('vendor/a.js');
    tagsFor('vendor/a.js')[0].onerror!();
    await expect(first).rejects.toThrow('Check your connection');
    expect(tagsFor('vendor/a.js')).toHaveLength(0);

    const second = addEngineScript('vendor/a.js');
    expect(tagsFor('vendor/a.js')).toHaveLength(1);
    tagsFor('vendor/a.js')[0].onload!();
    await expect(second).resolves.toBeUndefined();
  });

  it('S4: a second caller waits for a load that is still running instead of resolving early', async () => {
    const first = addEngineScript('vendor/b.js');
    let secondDone = false;
    const second = addEngineScript('vendor/b.js').then(() => (secondDone = true));
    expect(tagsFor('vendor/b.js')).toHaveLength(1);
    await Promise.resolve();
    expect(secondDone).toBe(false);
    tagsFor('vendor/b.js')[0].onload!();
    await Promise.all([first, second]);
    expect(secondDone).toBe(true);
  });
});

const at = '2026-11-01T00:00:00.000Z';
const capture = (id: string, over: Partial<KeyCapture> = {}): KeyCapture => ({ id, at, photo: id, sig: [1], ratio: 2, ...over });
const key = (...captures: KeyCapture[]): Item => ({ id: 'k', kind: 'key', name: 'Front door', photos: [], key: { flags: {}, idSource: 'unknown', ocrTokens: [], captures }, createdAt: at, updatedAt: at });

describe('photos saved before the scanner changed', () => {
  it('are measured again once, and keep their old numbers if the key can’t be found in them', async () => {
    const measure = vi.fn(async (photo: string) => {
      if (photo === 'broken') throw new Error('not a photo');
      return { ok: photo !== 'blurry', sig: [0.12345], top: [], bot: [], ratio: 3 } as unknown as Profile;
    });
    const once = await remeasure(key(capture('old'), capture('blurry'), capture('broken')), measure);
    expect(once.key!.captures.map((c) => [c.id, c.sig, c.ratio])).toEqual([['old', [0.123], 3], ['blurry', [1], 2], ['broken', [1], 2]]);
    expect(await remeasure(once, measure)).toEqual(once);
    expect(measure).toHaveBeenCalledTimes(3);
  });
});

describe('adding a photo to a saved key', () => {
  const schlage = { primary: { brand: 'Schlage', keyway: 'SC1', type: 'house', blank: 'SC1' }, source: 'text', tokens: ['SC1'], flags: { dnd: true, transponder: false } } as unknown as Identification;
  const engine = (score: number) => ({ Matcher: { compare: () => ({ score }) }, POSSIBLE_THRESHOLD: 55, SOURCE_RANK: { user: 5, text: 4, 'text-brand': 3, learned: 2, shape: 1, unknown: 0 } }) as unknown as Parameters<typeof addPhoto>[3];

  it('takes over what the stamp says when the photo lines up with the others', () => {
    const { item, low } = addPhoto(key(capture('a')), capture('b'), schlage, engine(80));
    expect([low, item.brand, item.key!.keyway, item.key!.flags.dnd]).toEqual([false, 'Schlage', 'SC1', true]);
  });

  it('adds only the photo when it may show a different key, so removing it puts everything back', () => {
    const before = key(capture('a'));
    const { item, low } = addPhoto(before, capture('b'), schlage, engine(20));
    expect(low).toBe(true);
    expect({ ...item, key: { ...item.key!, captures: item.key!.captures.slice(0, 1) } }).toEqual(before);
  });

  it('doesn’t call the first photo of a key different', () => {
    expect(addPhoto(key(), capture('a'), schlage, engine(0)).low).toBe(false);
  });
});
