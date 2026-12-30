import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasAgreed, knewHomebase, recordAgreement } from './agreement';
import { legalContact, licenceList, privacyDoc, termsDoc, type LegalDoc } from './legal';

const text = (doc: LegalDoc) => doc.sections.flatMap((s) => [s.title, ...s.body.flat()]).join('\n');

describe('the privacy policy', () => {
  it('describes no account, sync or provider in a build without sign-in', () => {
    const policy = text(privacyDoc(false, null));
    expect(policy).toMatch(/no account and no sync/);
    expect(policy).not.toMatch(/Supabase|Google|sign in|calendar link/i);
  });

  it('says what is stored, where and who can read it when sign-in exists', () => {
    const policy = text(privacyDoc(true, 'help@example.org'));
    expect(policy).toMatch(/Supabase/);
    expect(policy).toMatch(/not end-to-end encrypted/);
    expect(policy).toMatch(/IP address/);
    expect(policy).toMatch(/Delete my account and cloud copy/);
    expect(policy).toMatch(/help@example\.org/);
  });

  it('never shows a blank or placeholder contact', () => {
    expect(legalContact('')).toBeNull();
    expect(legalContact('[Owner: add the contact address]')).toBeNull();
    expect(legalContact(' help@homebase.app ')).toBe('help@homebase.app');
    expect(text(privacyDoc(false, null))).toMatch(/No contact address has been published yet/);
  });

  it('promises no ads, analytics or selling, and covers children', () => {
    const policy = text(privacyDoc(false, null));
    expect(policy).toMatch(/no ads, no analytics and no tracking/);
    expect(policy).toMatch(/does not sell or rent/);
    expect(policy).toMatch(/under 13/);
  });
});

describe('the terms of use', () => {
  const terms = text(termsDoc(true, null));

  it('carry the protections the app relies on', () => {
    expect(terms).toMatch(/not a diagnosis, an inspection or the advice of a licensed professional/);
    expect(terms).toMatch(/call 911/);
    expect(terms).toMatch(/“as is”/);
    expect(terms).toMatch(/total liability/);
    expect(terms).toMatch(/Only identify or copy keys you own or have permission to copy/);
    expect(terms).toMatch(/at least 18/);
    expect(terms).toMatch(/save a backup file regularly/);
  });

  it('mention accounts only when sign-in exists', () => {
    expect(terms).toMatch(/Accounts/);
    expect(text(termsDoc(false, null))).not.toMatch(/Accounts|Supabase|Google/);
  });
});

describe('the licence list', () => {
  it('names the bundled readers and typefaces, and the sync client only when it ships', () => {
    const names = (cloud: boolean) => licenceList(cloud).map((item) => item.name).join('\n');
    expect(names(false)).toMatch(/OpenCV/);
    expect(names(false)).toMatch(/Tesseract/);
    expect(names(false)).toMatch(/IBM Plex/);
    expect(names(false)).not.toMatch(/Supabase/);
    expect(names(true)).toMatch(/Supabase/);
  });

  it('describes Google Calendar only in a build that offers it', () => {
    expect(text(privacyDoc(true, null))).toMatch(/nothing from your Google Calendar/);
    const google = text(privacyDoc(true, null, false, true));
    expect(google).not.toMatch(/nothing from your Google Calendar/);
    expect(google).toMatch(/Limited Use/);
  });

  it('says questions can be sent only in a build that offers AI answers', () => {
    expect(text(privacyDoc(true, null))).toMatch(/questions are not sent anywhere/);
    const ai = text(privacyDoc(true, null, true));
    expect(ai).toMatch(/off unless you sign in and turn them on/);
    expect(ai).toMatch(/a short list about your home go through Supabase.* to Cloudflare/);
    expect(ai).toMatch(/leaves out your address, contacts, notes/);
    expect(ai).not.toMatch(/not sent anywhere/);
    expect(text(termsDoc(true, null, true))).toMatch(/AI answers/);
    expect(text(termsDoc(true, null))).not.toMatch(/AI answers/);
  });
});

describe('agreeing after the new name', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks everyone again, and explains the name only to people who knew the old one', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) });
    expect([hasAgreed(), knewHomebase()]).toEqual([false, false]);
    saved.set('homebase:terms-accepted', '2026-12-29-ai-google');
    expect([hasAgreed(), knewHomebase()]).toEqual([false, true]);
    recordAgreement();
    expect([hasAgreed(), knewHomebase()]).toEqual([true, false]);
  });
});
