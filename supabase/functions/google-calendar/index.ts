// Holds each person's Google key and hands their app an hour-long one. Deployed with verify_jwt off
// (see supabase/config.toml) because it checks the session itself. This file runs on Deno: it is outside
// the app's typecheck and build, and is one file so it can be pasted into the dashboard.
//
//   POST /functions/v1/google-calendar
//     { action: "connect", code, redirectUri } | { action: "token" }  ->  { connected, token, calendarId, expiresIn }
//     { action: "disconnect" }                                        ->  { connected: false }
//
// Secrets to set on the function: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Keys are never logged.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const HEADERS = {
  'Access-Control-Allow-Origin': '*', // Access is by session token, never by cookie.
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: HEADERS });

/** Same rule as calendar-feed: current projects provide SUPABASE_SECRET_KEYS, older ones the service-role key. */
function secretKey(): string | undefined {
  const dictionary = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (dictionary) {
    try {
      const keys = JSON.parse(dictionary) as Record<string, unknown>;
      const chosen = keys.default ?? Object.values(keys)[0];
      if (typeof chosen === 'string' && chosen) return chosen;
    } catch {
      // Not JSON: fall back to the legacy variable below.
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || undefined;
}

interface Tokens {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
}

async function googleTokens(form: Record<string, string>): Promise<Tokens> {
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(15_000) });
  return (await response.json().catch(() => ({ error: `status ${response.status}` }))) as Tokens;
}

const CALENDAR = JSON.stringify({ summary: 'Domora', description: 'Home jobs from Domora. Changes here change Domora too.' });

/** The calendar made last time if this Google account still has it, or a new one. */
async function findOrMakeCalendar(token: string, known: string | null): Promise<string> {
  const api = 'https://www.googleapis.com/calendar/v3/calendars';
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (known) {
    const last = `${api}/${encodeURIComponent(known)}`;
    const found = await fetch(`${last}/events?maxResults=1`, { headers });
    if (found.ok) {
      // The app was called Homebase until December 2026. A name the person chose themselves is left alone.
      const { summary } = (await found.json().catch(() => ({}))) as { summary?: string };
      if (summary === 'Homebase') await fetch(last, { method: 'PATCH', headers, body: CALENDAR });
      return known;
    }
  }
  const made = await fetch(api, { method: 'POST', headers, body: CALENDAR });
  const id = ((await made.json().catch(() => null)) as { id?: string } | null)?.id;
  if (!made.ok || !id) throw new Error(`calendar status ${made.status}`);
  return id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  const client_id = Deno.env.get('GOOGLE_CLIENT_ID');
  const client_secret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!url || !key || !client_id || !client_secret) {
    console.error('google-calendar: missing project keys, GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET');
    return reply(503, { error: 'unavailable' });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const session = /^Bearer (.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
  const { data: who } = session ? await supabase.auth.getUser(session) : { data: { user: null } };
  if (!who.user) return reply(401, { error: 'signed-out' });
  const user_id = who.user.id;
  const links = supabase.from('google_calendar_links');

  try {
    const body = (await req.json().catch(() => null)) as { action?: unknown; code?: unknown; redirectUri?: unknown } | null;
    const { data: link, error: readError } = await links.select('refresh_token, calendar_id').eq('user_id', user_id).maybeSingle();
    if (readError) throw new Error(`read ${readError.code}`);

    if (body?.action === 'connect') {
      if (typeof body.code !== 'string' || typeof body.redirectUri !== 'string') return reply(400, { error: 'request' });
      const tokens = await googleTokens({ grant_type: 'authorization_code', code: body.code, redirect_uri: body.redirectUri, client_id, client_secret });
      if (!tokens.access_token || !tokens.refresh_token) throw new Error(`code ${tokens.error ?? 'no key returned'}`);
      const calendarId = await findOrMakeCalendar(tokens.access_token, link?.calendar_id ?? null);
      const { error } = await links.upsert({ user_id, refresh_token: tokens.refresh_token, calendar_id: calendarId });
      if (error) throw new Error(`save ${error.code}`);
      return reply(200, { connected: true, token: tokens.access_token, calendarId, expiresIn: tokens.expires_in });
    }

    if (body?.action === 'disconnect') {
      if (link?.refresh_token) {
        // Best effort: the key is forgotten here even if Google can't be reached.
        await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: link.refresh_token }) }).catch(() => undefined);
        const { error } = await links.update({ refresh_token: null }).eq('user_id', user_id);
        if (error) throw new Error(`forget ${error.code}`);
      }
      return reply(200, { connected: false });
    }

    if (body?.action !== 'token') return reply(400, { error: 'request' });
    if (!link?.refresh_token) return reply(200, { connected: false });
    const tokens = await googleTokens({ grant_type: 'refresh_token', refresh_token: link.refresh_token, client_id, client_secret });
    // The person removed Domora in their Google account, or the key expired.
    if (tokens.error === 'invalid_grant') return reply(200, { connected: false, reconnect: true });
    if (!tokens.access_token) throw new Error(`refresh ${tokens.error ?? 'failed'}`);
    return reply(200, { connected: true, token: tokens.access_token, calendarId: link.calendar_id, expiresIn: tokens.expires_in });
  } catch (cause) {
    console.error(`google-calendar: ${cause instanceof Error ? cause.message : 'failed'}`);
    return reply(502, { error: 'unavailable' });
  }
});
