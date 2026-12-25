import { readFlag, writeFlag } from '../lib/deviceFlags';
import { cloudConfig } from './config';

/** The build offers AI answers: it has a project, and the owner switched them on (docs/AI-SERVER.md). */
export const AI_ANSWERS = import.meta.env.VITE_AI_ANSWERS === 'on' && cloudConfig() !== null;

export const aiTurnedOn = () => AI_ANSWERS && readFlag('homebase:ai-answers') === 'on';
export const turnAi = (on: boolean) => writeFlag('homebase:ai-answers', on ? 'on' : 'off');

export const AI_LINE = 'If you turn on AI answers, questions the built-in guides can’t answer are sent to an open-source model hosted by Cloudflare.';

/** The model sometimes writes Markdown; the chat shows plain text, line by line. */
export const plainReply = (text: string) => text.replace(/\*\*|`|^#+[ \t]+/gm, '').replace(/^[ \t]*[*-][ \t]+/gm, '• ').trim();

/** Asks the model through the project's `assistant` function. Only the question is sent. Throws a message fit to show. */
export async function askModel(question: string): Promise<string> {
  const { getClient } = await import('./client');
  const client = await getClient();
  const { data, error } = await client.functions.invoke<{ text?: unknown }>('assistant', { body: { question: question.slice(0, 500) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new Error(status === 429 ? 'That’s all the AI answers for today. The built-in guides still work.' : status === 401 ? 'Sign in again to use AI answers.' : 'The AI model didn’t reply. Try again in a minute.');
  }
  if (typeof data?.text !== 'string' || !data.text) throw new Error('The AI model didn’t reply. Try again in a minute.');
  return plainReply(data.text);
}
