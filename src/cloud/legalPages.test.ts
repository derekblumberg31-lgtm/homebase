import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legalPageFlags, renderLegalPages, validContact, validEffectiveDate, validLegalText } from './legalPages';

const read = (name: string) => readFileSync(new URL(`../../supabase/${name}`, import.meta.url), 'utf8');
const templates = { privacy: read('privacy.template.html'), terms: read('terms.template.html') };

const full = {
  supabaseUrl: 'https://abc.supabase.co',
  supabaseKey: 'sb_publishable_test',
  contact: 'privacy@homebase-test.invalid',
  operator: 'Example Household LLC',
  jurisdiction: 'the State of Oregon, USA',
  effectiveDate: '2026-03-09',
};
const none = { privacy: null, terms: null };

describe('the legal pages are only published when every value they need is set', () => {
  it('publishes both with everything set, with no placeholder left', () => {
    const pages = renderLegalPages(templates, full);
    for (const page of [pages.privacy!, pages.terms!]) {
      expect(page).toContain('Example Household LLC');
      expect(page).toContain('privacy@homebase-test.invalid');
      expect(page).toContain('9 March 2026');
      expect(page).not.toContain('{{');
    }
    expect(pages.terms).toContain('the State of Oregon, USA');
    expect(legalPageFlags(pages)).toEqual({ privacy: true, terms: true });
  });

  it('publishes nothing without a Supabase project, or with a URL but no key', () => {
    expect(renderLegalPages(templates, { ...full, supabaseUrl: '' })).toEqual(none);
    expect(renderLegalPages(templates, { ...full, supabaseKey: ' ' })).toEqual(none);
    expect(renderLegalPages(templates, { ...full, supabaseUrl: 'http://abc.supabase.co' })).toEqual(none);
  });

  it('publishes nothing while the contact is missing or still a placeholder', () => {
    for (const contact of [undefined, '', '   ', '[Owner: add the contact address]', 'Owner: fill in']) {
      expect(renderLegalPages(templates, { ...full, contact }), String(contact)).toEqual(none);
    }
    expect(validContact('x'.repeat(201))).toBe(false);
  });

  it('rejects obvious placeholders in any case, but not ordinary words that contain them', () => {
    for (const text of ['TBD', 'tbd', 'ToDo', 'TBA', 'N/A', 'n/a', 'Your Name', 'YOUR COMPANY', 'privacy@example.com', 'help@EXAMPLE.org', 'Lorem ipsum', 'xxx', 'XXXX-XXXX', 'ChangeMe']) {
      expect(validLegalText(text), text).toBe(false);
      expect(renderLegalPages(templates, { ...full, contact: text }), text).toEqual(none);
      expect(renderLegalPages(templates, { ...full, operator: text }), text).toEqual(none);
    }
    for (const text of ['Maple Street Household LLC', 'privacy@homebase-test.invalid', 'the State of Oregon, USA', 'Tabard & Daughters', 'Todos Home Co']) {
      expect(validLegalText(text), text).toBe(true);
    }
  });

  it('publishes nothing while the operator is missing or a placeholder', () => {
    for (const operator of [undefined, '', '  ', '{{OPERATOR}}', '[name]']) {
      expect(renderLegalPages(templates, { ...full, operator }), String(operator)).toEqual(none);
    }
  });

  it('publishes nothing without a real effective date', () => {
    for (const effectiveDate of [undefined, '', 'soon', '03/09/2026', '2026-02-30', '2026-13-01']) {
      expect(renderLegalPages(templates, { ...full, effectiveDate }), String(effectiveDate)).toEqual(none);
    }
    expect(validEffectiveDate('2026-02-28')).toBe(true);
  });

  it('keeps the privacy page but not the terms page when the governing law is missing', () => {
    for (const jurisdiction of [undefined, '', ' ', '[state]']) {
      const pages = renderLegalPages(templates, { ...full, jurisdiction });
      expect(pages.terms, String(jurisdiction)).toBeNull();
      expect(pages.privacy).toContain('Example Household LLC');
      expect(pages.privacy).not.toContain('terms.html');
      expect(legalPageFlags(pages)).toEqual({ privacy: true, terms: false });
    }
  });

  it('links the pages to each other only when both exist', () => {
    const pages = renderLegalPages(templates, full);
    expect(pages.privacy).toContain('href="terms.html"');
    expect(pages.terms).toContain('href="privacy.html"');
  });

  it('escapes what it is given, and a value cannot smuggle in a placeholder', () => {
    const pages = renderLegalPages(templates, { ...full, contact: 'help@homebase-test.invalid <b>', operator: 'A & B "Home"' });
    expect(pages.privacy).toContain('help@homebase-test.invalid &lt;b&gt;');
    expect(pages.privacy).toContain('A &amp; B &quot;Home&quot;');
    expect(validLegalText('{{CONTACT}}')).toBe(false);
  });
});

describe('what the pages say', () => {
  const { privacy, terms } = renderLegalPages(templates, full);

  it('the privacy page names who it shares with and what Google gives', () => {
    expect(privacy).toMatch(/our hosting provider/);
    expect(privacy).not.toMatch(/GitHub/);
    expect(privacy).toMatch(/Supabase/);
    expect(privacy).toMatch(/processor/);
    expect(privacy).toMatch(/openid.*email.*profile/s);
    expect(privacy).toMatch(/Google API Services User Data Policy/);
    expect(privacy).toMatch(/Limited Use/);
    expect(privacy).toMatch(/not end-to-end encrypted/);
    expect(privacy).toMatch(/under 13/);
    expect(privacy).toMatch(/Delete my account and cloud copy/);
    expect(privacy).toMatch(/Save a backup/);
    expect(privacy).toMatch(/request logs/);
    // The export is not the whole of what is held, and the page says what else is.
    expect(privacy).not.toMatch(/everything we hold is the backup/);
    expect(privacy).toMatch(/Your account record/);
    expect(privacy).toMatch(/device label and id/);
    expect(privacy).toMatch(/Calendar link:/);
  });

  it('the privacy page does not claim a certification', () => {
    expect(privacy).not.toMatch(/certified|compliant|SOC ?2|ISO ?27001|Privacy Shield/i);
    expect(terms).not.toMatch(/certified|compliant|SOC ?2|ISO ?27001/i);
  });

  it('the terms page carries the safety warning', () => {
    expect(terms).toMatch(/Important: safety/);
    expect(terms).toMatch(/shut-off/);
    expect(terms).toMatch(/emergency number/);
    expect(terms).toMatch(/licensed professional/);
    expect(terms).toMatch(/Assistant/);
    expect(terms).toMatch(/responsible for keeping backups/);
    expect(terms).toMatch(/“as is”/);
  });

  it('the terms page keeps the content with the user and takes only the licence to store and sync it', () => {
    expect(terms).toMatch(/yours/);
    expect(terms).toMatch(/store, copy and sync your content only as needed/);
  });
});
