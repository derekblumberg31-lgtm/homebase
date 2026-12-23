// Passes a signed-in person's question to the open-source model server and returns its reply.
// Deployed with verify_jwt off (see supabase/config.toml) because it checks the session itself, which
// works with both old and new Supabase signing keys. This file runs on Deno: it is outside the app's
// typecheck and build, and is one file so it can be pasted into the dashboard.
//
//   POST /functions/v1/assistant   { "question": "..." }  ->  { "text": "..." }
//
// Secrets to set on the function: MODEL_URL (https, no path) and MODEL_KEY. The app never sees either.
// Questions and replies are never logged or stored here.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const MAX_QUESTION = 500;
const HEADERS = {
  'Access-Control-Allow-Origin': '*', // Access is by session token, never by cookie.
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (status: number, body: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: HEADERS });

const SYSTEM = [
  'You are the Homebase assistant. You help homeowners in the United States look after a home.',
  'Answer in plain English in at most 120 words. Use short sentences. No headings, tables or emoji.',
  'If the question is not about a home, say you can only help with the home.',
  'If anyone could be in danger (gas, fire, smoke, carbon monoxide, electric shock, flooding near electricity), tell them to leave and call 911 first.',
  'Never give steps for gas lines, electrical panel or wiring work, roof work, structural changes, refrigerant or garage door springs. Say to call a licensed professional.',
  'If you are not sure, say so. Never invent brands, prices, laws or part numbers.',
].join(' ');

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  const modelUrl = Deno.env.get('MODEL_URL');
  const modelKey = Deno.env.get('MODEL_KEY');
  if (!url || !key || !modelUrl?.startsWith('https://') || !modelKey) {
    console.error('assistant: missing project keys, MODEL_URL (https) or MODEL_KEY');
    return reply(503, { error: 'unavailable' });
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const token = /^Bearer (.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
  const { data: session } = token ? await supabase.auth.getUser(token) : { data: { user: null } };
  if (!session.user) return reply(401, { error: 'signed-out' });

  const body = (await req.json().catch(() => null)) as { question?: unknown } | null;
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > MAX_QUESTION) return reply(400, { error: 'question' });

  const { data: allowed, error } = await supabase.rpc('take_assistant_turn', { asker: session.user.id });
  if (error) {
    console.error(`assistant: limit check failed ${error.code ?? ''}`);
    return reply(503, { error: 'unavailable' });
  }
  if (!allowed) return reply(429, { error: 'limit' });

  try {
    // shortcut: waits for the whole reply; stream it if the model is slow enough that people give up.
    const response = await fetch(new URL('/v1/chat/completions', modelUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${modelKey}` },
      body: JSON.stringify({ messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: question }], max_tokens: 220, temperature: 0.3 }),
      signal: AbortSignal.timeout(100_000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const result = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = result.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() : '';
    if (!text) throw new Error('empty reply');
    return reply(200, { text });
  } catch (cause) {
    console.error(`assistant: model server ${cause instanceof Error ? cause.message : 'failed'}`);
    return reply(502, { error: 'unavailable' });
  }
});
