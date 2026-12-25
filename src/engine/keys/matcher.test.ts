import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The engine is made of classic scripts, so the matcher is run the way the browser runs it: after its settings.
const read = (name: string) => readFileSync(new URL(`../../../public/engine/${name}`, import.meta.url), 'utf8');
const { Matcher, MATCH_THRESHOLD } = new Function(`${read('engine-config.js')}\n${read('match.js')}\nreturn { Matcher, MATCH_THRESHOLD };`)();

const N = 256;
let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A Kwikset blade in inches: 1.1 long, 0.335 tall, cuts 0.15 apart, 0.023 deeper per step, 45° sides. `photo` adds a little drift and noise. */
function key(code: string, photo = false) {
  const shift = photo ? (random() - 0.5) * 5 : 0;
  const stretch = photo ? 1 + (random() - 0.5) * 0.03 : 1;
  let wobble = 0;
  const top = Array.from({ length: N }, (_, i) => {
    const x = ((i - shift) / stretch / N) * 1.1;
    if (photo) wobble = wobble * 0.8 + (random() - 0.5) * 0.012;
    const depths = [...code].map((step, k) => 0.006 + Number(step) * 0.023 - Math.max(0, Math.abs(x - 0.247 - k * 0.15) - 0.042));
    return Math.max(0, Math.max(0, ...depths) / 0.335 + wobble);
  });
  return { sig: top, top, bot: top.map(() => 0), ratio: 3.28, headShape: 'round' };
}
const score = (a: object, b: object): number => Matcher.compare(a, b).score;

describe('comparing two keys', () => {
  it('knows the same key in another photo', () => {
    for (const code of ['53553', '52522', '33336', '34332', '25414', '44433', '62335', '13542', '55255', '32123']) {
      for (let photo = 0; photo < 6; photo++) expect(score(key(code, true), key(code)), code).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    }
  });

  it('tells keys apart when one cut is a single step different, even a cut that only shows as a slope', () => {
    for (const [saved, other] of [['35241', '35341'], ['25414', '25424'], ['52623', '53623'], ['65246', '65346']]) {
      expect(score(key(other), key(saved)), `${other} against ${saved}`).toBeLessThan(MATCH_THRESHOLD);
    }
  });
});
