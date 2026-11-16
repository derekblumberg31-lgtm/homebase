import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../styles/app.css', import.meta.url), 'utf8');
const print = css.slice(css.indexOf('@media print'));

describe('report print styles', () => {
  it('force black ink on every report element, so no screen colour (dark theme grey) can win', () => {
    expect(print).toMatch(/\.report \*\s*\{\s*color: #000 !important;/);
  });
  it('stacks each report row into labelled lines on a phone, on screen only, and never breaks ordinary words', () => {
    const phone = /@media screen and \(max-width: 600px\)\s*\{\s*\.report-table-wrap[\s\S]*?\n\}\n/.exec(css)?.[0] ?? '';
    expect(phone).toMatch(/content: attr\(data-label\)/);
    expect(phone).toMatch(/overflow-wrap: break-word/);
    expect(phone).not.toMatch(/overflow-wrap: anywhere|word-break: (break-all|break-word)/);
    // Print keeps the real table.
    expect(print).toMatch(/\.report thead\s*\{\s*display: table-header-group/);
  });
  it('hides the floating add button, so it is not drawn on every printed page', () => {
    expect(/\.add-fab,[^{]*\{[^}]*display: none !important/.test(print) || /[^-]\.add-fab[^{]*\{[^}]*display: none !important/.test(print)).toBe(true);
  });
});
