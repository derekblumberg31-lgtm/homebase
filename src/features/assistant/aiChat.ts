import type { ChatTurn } from '../../cloud/aiAnswers';
import type { HomeData } from '../../data/store';
import type { HomeSystem, Item } from '../../data/types';
import { formatDate, toDateInput } from '../../lib/dates';
import { aboutMiles, aboutPace, repeatText } from '../cars/miles';
import { currentSeason } from '../home/insights';
import { PROPERTY_TYPE_LABEL, SYSTEM_LIFESPAN } from '../property/labels';
import { coversFor, endsText } from '../records/coverage';
import { noGas } from '../safety/safety';
import { compareUrgency, countdownParts, withInfo } from '../tasks/taskMath';
import type { IssueState } from './IssueAnswer';
import type { Answer } from './provider';

// What the AI model is given, and what is made of its reply. Everything that leaves the device with a
// chat is decided in this file, and the privacy policy (features/legal/legal.ts) describes it.

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  /** What was typed, or what the AI wrote. */
  text?: string;
  /** Typed with AI off, so it is never sent, even if AI is turned on later in the same chat. */
  local?: boolean;
  /** Still being answered. */
  writing?: boolean;
  /** The built-in answer. Under an AI reply, only its guide, or its jobs and links, are shown. */
  answer?: Answer;
  /** Where the homeowner has got to in a guide. */
  issue?: IssueState;
  /** Why this is the built-in answer when the AI was asked. */
  notice?: string;
}

/** Longer than this and it's a conversation, not a look-up. */
const LOOK_UP_WORDS = 14;

/** "What should I do this weekend?" wants advice. "What's due this week?" is a look-up. */
const WANTS_ADVICE = /^\s*what (should|can|could) (i|we) do\b/i;

/**
 * Whether the built-in answer is the one to show, with AI on. Danger always is. So is what the home
 * knows exactly, like a date or a phone number. Small talk is too, until there's a chat for it to be about.
 */
export const staysBuiltIn = ({ own }: Answer, question: string, talking: boolean) =>
  own === 'danger' || (own === 'saved' && !WANTS_ADVICE.test(question) && question.trim().split(/\s+/).length <= LOOK_UP_WORDS) || (own === 'chat' && !talking);

const HOME_LIMIT = 4000;
const NOTES_LIMIT = 1500;
const TURN_LIMIT = 1000;
const TURNS = 7;

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * This home in a page of plain text: what it is, what's in it, its cars, jobs and warranties. Never an
 * address, a person, a contact, a note, a place where something is kept, a code, a key, a photo, a serial
 * number or VIN, or what anything cost.
 */
export function homeSheet(data: HomeData, now: number): string {
  const today = toDateInput(new Date(now));
  const year = new Date(now).getFullYear();
  const { property } = data;
  const made = ({ name, brand, model }: HomeSystem | Item) => {
    const makes = [brand, model].filter((part): part is string => Boolean(part && !name.toLowerCase().includes(part.toLowerCase())));
    return oneLine(name) + (makes.length ? ` (${makes.map(oneLine).join(' ')})` : '');
  };
  const since = (from?: number) => from && `from ${from}, ${year - from < 1 ? 'under a year' : `about ${year - from} years`} old`;
  const row = (...parts: (string | number | false | null | undefined)[]) => `- ${parts.filter(Boolean).join(', ')}`;
  const list = (title: string, rows: string[]) => (rows.length ? [`${title}:`, ...rows] : []);

  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now).sort(compareUrgency);
  const things = data.items.filter((i) => i.kind === 'appliance' || i.kind === 'electronics');
  const lines = [
    `Today: ${new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${currentSeason(now)}`,
    `Home: ${[property?.type ? PROPERTY_TYPE_LABEL[property.type] : 'Home', property?.yearBuilt && `built in ${property.yearBuilt}`, property?.ownership === 'rent' && 'rented', noGas(data) ? 'no gas' : data.settings.hasGas && 'has gas'].filter(Boolean).join(', ')}`,
    ...list('Systems', data.systems.slice(0, 12).map((s) => row(made(s), since(s.installYear), SYSTEM_LIFESPAN[s.kind] && `most last around ${SYSTEM_LIFESPAN[s.kind]} years`))),
    ...list('Appliances', things.slice(0, 12).map((i) => row(made(i), since(Number(i.purchaseDate?.slice(0, 4)) || undefined)))),
    ...list(
      'Cars',
      data.items.flatMap((i) => (i.car ? [row(oneLine(i.name), i.car.fuel, i.car.awd && 'all-wheel drive', aboutMiles(i.car, today), `drives ${aboutPace(i.car)}`)] : [])).slice(0, 4),
    ),
    ...list(
      'Open jobs, most urgent first',
      open.slice(0, 12).map(({ task, info }) => {
        const car = data.items.find((i) => i.id === task.itemId && i.car);
        return row(oneLine(task.name), car && `for the ${oneLine(car.name)}`, lower(countdownParts(info).label), task.recurring && lower(repeatText(task)));
      }),
    ),
    ...list('Warranties', coversFor(data, now).filter((c) => c.record?.kind !== 'insurance' && c.state !== 'ended').slice(0, 8).map((c) => row(oneLine(c.title), lower(endsText(c))))),
    ...list('Finished lately', [...data.serviceEvents].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((e) => row(oneLine(e.title), formatDate(e.date)))),
  ];
  while (lines.join('\n').length > HOME_LIMIT) lines.pop();
  return lines.join('\n');
}

/** What the built-in guides say on this question, for the model to go by. Only general advice: an answer from what's saved is never passed on. */
export function guideNotes({ own, unmatched, issue, title, text, steps, safety }: Answer): string {
  if (own || unmatched) return '';
  return [title, text, ...(steps ?? []), issue?.guide.proOnly && `Only a professional: ${issue.guide.proOnly.join(' ')}`, safety].filter(Boolean).join('\n').slice(0, NOTES_LIMIT);
}

/** Stands in for a built-in answer, which can hold what's saved. Without it, the model would answer that question again. */
const ANSWERED = '(Homebase showed its own answer to this.)';

/** The chat so far: what was typed and what the AI wrote. */
export function turnsFor(messages: Message[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  let unsent = false;
  for (const { role, text, writing, local, answer } of messages) {
    if (role === 'user') unsent = Boolean(local);
    const content = text ?? (answer && ANSWERED);
    if (content && !writing && !unsent) turns.push({ role, content });
  }
  const recent = turns.slice(-TURNS).map(({ role, content }) => ({ role, content: content.slice(-TURN_LIMIT) }));
  return recent[0]?.role === 'assistant' ? recent.slice(1) : recent;
}

export interface Block {
  list?: 'ol' | 'ul';
  /** The number a list goes on from, after something in between. */
  start?: number;
  lines: string[];
}

/** An AI reply as paragraphs and lists: "1." and "•" lines become list items. */
export function replyBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split('\n')) {
    const [, number, item] = /^\s*(?:(\d{1,2})[.)]|•)\s+(.*)/.exec(line) ?? [];
    const list = item === undefined ? undefined : number ? 'ol' : 'ul';
    if (!line.trim()) continue;
    const last = blocks.at(-1);
    if (list && last?.list === list) last.lines.push(item);
    else blocks.push({ list, start: number ? Number(number) : undefined, lines: [list ? item : line.trim()] });
  }
  return blocks;
}
