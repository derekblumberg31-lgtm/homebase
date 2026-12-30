/**
 * The privacy page and the terms page are made at build time, from supabase/privacy.template.html and
 * supabase/terms.template.html. A page is published only when every value it needs is set and usable, so a
 * build can never ship a page with a blank operator, contact, date or governing law, or one that describes a
 * sign-in the app doesn't have. Both pages need a Supabase project (the same test that switches sync on),
 * an operator name, a contact address and an effective date. The terms page also needs a governing law.
 */

import { parseCloudConfig } from './config';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Obvious leftovers that must never be published as an operator, contact or law: tbd, todo, tba, n/a, "your name", "your company", example.com, example.org, lorem, xxx, changeme. */
const PLACEHOLDER = /\b(tbd|todo|tba)\b|(^|[^a-z])n\/a([^a-z]|$)|your name|your company|example\.(com|org)|lorem|xxx|changeme/i;

/** Usable text for a page: something is there, it is short, and it isn't a leftover placeholder. */
export function validLegalText(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  return text.length > 0 && text.length <= 200 && !/[[\]{}]|owner:/i.test(text) && !PLACEHOLDER.test(text);
}

/** The contact line. Same rule as every other legal value. */
export const validContact = validLegalText;

/** A real calendar date written YYYY-MM-DD (so the page can't say "soon" or "01/02/03"). */
export function validEffectiveDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

export interface LegalEnv {
  supabaseUrl?: unknown;
  supabaseKey?: unknown;
  contact?: unknown;
  operator?: unknown;
  jurisdiction?: unknown;
  effectiveDate?: unknown;
  /** 'on' when the build offers AI answers. */
  aiAnswers?: unknown;
  /** Set when the build offers two-way Google Calendar. */
  googleCalendarClientId?: unknown;
}

export interface LegalTemplates {
  privacy: string;
  terms: string;
}

export interface LegalPages {
  privacy: string | null;
  terms: string | null;
}

/** "2026-03-09" as "9 March 2026", the same everywhere. */
function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Fills every {{NAME}} in one pass, so a value that looks like a placeholder can't be filled in later. */
function fill(template: string, values: Record<string, string>): string | null {
  const page = template.replace(/\{\{([A-Z_]+)\}\}/g, (whole, name: string) => (name in values ? values[name] : whole));
  return page.includes('{{') ? null : page;
}

/** What AI answers send and to whom, word for word in the app's policy and on the published page. Has to match features/assistant/aiChat.ts. */
export const AI_PRIVACY = [
  'AI answers are off unless you sign in and turn them on. When they are on, what you ask Homie, the chat so far and a short list about your home go through Supabase, our sign-in provider, to Cloudflare, which runs an open-source AI model for us.',
  'The list has your home’s type and age, whether you rent and whether there is gas; the names, makes, models and ages of your systems and appliances; your cars with their fuel, drive and mileage; the names and dates of your open and recent jobs; and when your warranties end. Names are sent as you typed them. It leaves out your address, contacts, notes, where things are kept, codes, keys, photos, files, serial numbers, VINs and what anything cost.',
  'Emergencies Homie recognizes are always answered on your device. Cloudflare says it doesn’t train AI on what it is sent or on its replies, and doesn’t keep them once it has answered, except where the law or its agreements require. We keep a daily count of your messages to limit use, but not the messages, the list or the replies. Don’t type anything private.',
];

/** Both finished pages; each is null when it should not be published. */
export function renderLegalPages(templates: LegalTemplates, env: LegalEnv): LegalPages {
  // The same test the app uses to switch sync on, so the pages exist exactly when the sign-in does.
  if (!parseCloudConfig(env.supabaseUrl, env.supabaseKey)) return { privacy: null, terms: null };
  if (!validContact(env.contact) || !validLegalText(env.operator) || !validEffectiveDate(env.effectiveDate)) return { privacy: null, terms: null };

  const common = {
    CONTACT: escapeHtml(env.contact.trim()),
    OPERATOR: escapeHtml(env.operator.trim()),
    EFFECTIVE_DATE: escapeHtml(longDate(env.effectiveDate.trim())),
  };
  const terms = validLegalText(env.jurisdiction) ? fill(templates.terms, { ...common, JURISDICTION: escapeHtml(env.jurisdiction.trim()), PRIVACY_LINK: '<a href="privacy.html">privacy policy</a>' }) : null;
  const assistant =
    env.aiAnswers === 'on'
      ? `Homie is the built-in assistant. Its guides run on your device. ${AI_PRIVACY.join(' ')}`
      : 'Homie, the built-in assistant, runs on your device. Your questions and your home’s details are not sent anywhere to answer them.';
  const google = env.googleCalendarClientId
    ? 'Connecting Google Calendar is optional and separate from signing in. If you do, Homebase makes one calendar in your Google account and can see and change only that calendar. It sends the name and next date of each open job, and reads the events in that calendar to update your jobs and to add events you put there as jobs. The key Google gives us is stored with your account at Supabase, where the app can’t read it, and is deleted when you disconnect or delete your account. The Homebase calendar stays in your Google account until you delete it there. Homebase does not ask for anything from your other calendars, Gmail, Drive, contacts or any other Google service.'
    : 'Homebase does not ask for, and does not receive, anything from your Google Calendar, Gmail, Drive, contacts or any other Google service.';
  const privacy = fill(templates.privacy, { ...common, ASSISTANT: assistant, GOOGLE_CALENDAR: google, TERMS_NOTE: terms ? '<p>The <a href="terms.html">terms of use</a> explain the rules for using Homebase.</p>' : '' });
  // The terms page points at the privacy page, so it can't stand without it.
  return privacy ? { privacy, terms } : { privacy: null, terms: null };
}
