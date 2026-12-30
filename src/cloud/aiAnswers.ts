import { readFlag, writeFlag } from '../lib/deviceFlags';
import { cloudConfig } from './config';

/** The build offers AI answers: it has a project, and the owner switched them on (docs/AI-SERVER.md). */
export const AI_ANSWERS = import.meta.env.VITE_AI_ANSWERS === 'on' && cloudConfig() !== null;

export const aiTurnedOn = () => AI_ANSWERS && readFlag('homebase:ai-answers') === 'on';
export const turnAi = (on: boolean) => writeFlag('homebase:ai-answers', on ? 'on' : 'off');

// What is sent is decided in features/assistant/aiChat.ts. Change these, AI_PRIVACY in legalPages.ts and it together.
export const AI_LINE = 'With AI answers on, what you ask Homie and a short list of your systems, appliances, cars, jobs and warranties go to an open-source model hosted by Cloudflare.';
export const AI_LEFT_OUT = 'The list leaves out your address, contacts, notes, codes and photos.';

/** The model sometimes writes Markdown or its own thinking; the chat shows neither. */
export const plainReply = (text: string) =>
  text
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/\*\*|`|^#+[ \t]+/gm, '')
    .replace(/^([ \t]*)[*-][ \t]+/gm, '$1• ')
    .trim();

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const NO_REPLY = 'The AI didn’t reply.';

/** A reply that was cut off, up to its last whole sentence. "2." starts a step, so it doesn't end one. */
const wholeSentences = (text: string) => /^[\s\S]*[^\d\s][.!?](?=\s|$)/.exec(text)?.[0] ?? '';

/**
 * Puts the reply together as it streams in, one `data: {json}` line at a time, and hands over the text
 * so far. If the connection drops, what arrived is kept.
 */
export async function readReply(body: ReadableStream<Uint8Array>, onText: (text: string) => void): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let text = '';
  let finished = false;
  const take = (line: string) => {
    const json = line.startsWith('data:') ? line.slice(5).trim() : '';
    if (!json || json === '[DONE]') return;
    const choice = (JSON.parse(json) as { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[] }).choices?.[0];
    text += choice?.delta?.content ?? '';
    if (choice?.finish_reason === 'stop') finished = true;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split('\n');
      pending = done ? '' : (lines.pop() ?? '');
      const before = text.length;
      lines.forEach(take);
      if (text.length > before) onText(plainReply(text));
      if (done) break;
    }
  } catch {
    // Dropped part way.
  }
  return finished ? plainReply(text) : wholeSentences(plainReply(text));
}

/** Asks the model through the project's `assistant` function, and streams its reply. Throws a message fit to show. */
export async function askModel(chat: { messages: ChatTurn[]; home: string; notes: string }, onText: (text: string) => void): Promise<string> {
  const { getClient } = await import('./client');
  const client = await getClient();
  // The library hands back the response itself when it streams.
  const { data, error } = await client.functions.invoke<Response>('assistant', { body: chat, timeout: 60_000 });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new Error(status === 429 ? 'That’s all the AI replies for today.' : status === 401 ? 'Sign in again to use AI answers.' : NO_REPLY);
  }
  const text = data?.body ? await readReply(data.body, onText) : '';
  if (!text) throw new Error(NO_REPLY);
  return text;
}
