import type { HomeData } from '../../data/store';
import { coversFor } from '../records/coverage';
import { shutoffLocation } from '../safety/safety';
import { withInfo } from '../tasks/taskMath';
import { carAnswer } from './carAnswers';
import { asCar, CAR_GUIDES, carGuideFor, carReply, isCarQuestion } from './carGuides';
import { GUIDES, isCarGuide, type Guide, type GuideAction } from './guides';
import { asJobName, commonReply, dangerReply, homeReply, spell, tidy, withoutHello } from './phrases';
import { findSubject, isCriticalGuide, issueContextFor, type IssueContext } from './issueContext';
import { savedAnswer, searchAnswer } from './saved';

export interface Answer {
  title?: string;
  text: string;
  steps?: string[];
  safety?: string;
  actions?: GuideAction[];
  /** Where the answer came from, shown under it. */
  source: string;
  /** Nothing built in matched. */
  unmatched?: boolean;
  /**
   * What makes this Homie's own to answer even with AI on: danger, what the home has saved (or how
   * Homebase works), or small talk. Everything else is general advice, which the AI can put better.
   */
  own?: 'danger' | 'saved' | 'chat';
  /** A homeowner problem: the guide, plus what this home already knows about it. */
  issue?: { guide: Guide; question: string; context: IssueContext };
}

/**
 * Anything that can answer a homeowner's question. LocalGuideProvider works offline from the guide
 * library and the home's own data. With AI on, AssistantChat asks it first: see staysBuiltIn in aiChat.ts.
 */
export interface AssistantProvider {
  name: string;
  answer(question: string, data: HomeData, now: number): Promise<Answer>;
}

/** "The stove’s light" is about the stove. */
const words = (s: string) => s.toLowerCase().replace(/[’']s\b|[’']/g, '').split(/[^a-z0-9/]+/).filter(Boolean);

/** "How do I clean the oven?" and "replace the oven" name a thing, not a fault, so one matching word isn't enough to open a trouble guide. */
const CHORE = /^(how|what|which|when|where|can|could|should|is|do|does)\b.*\b(add|adjust|buy|change|choose|clean|cover|flush|hang|hide|install|insulate|loose|move|organize|paint|pick|refinish|remove|replace|sand|seal|set|stain|store|use|wash)\b|^(add|adjust|buy|change|choose|clean|cover|flush|hang|hide|install|insulate|move|organize|paint|refinish|remove|replace|sand|seal|set|stain|store|wash)\b|^(what (temperature|size|kind|type|color)|how (long|many)|is it (safe|ok|okay|normal))\b/;

/** Says something quit without saying what kind of thing it is. Only used when no guide matches, so "the heat stopped working" stays about heat. */
const QUIT = /\b(stopped|not working|(isn|doesn|don|won)t (work(ing)?|start|turn on|run))\b/;

function scoreGuide(guide: Guide, question: string): number {
  const q = question.toLowerCase();
  const tokens = new Set(words(question));
  // "Radiators" is "radiator", unless the guide lists both: then it would count twice.
  const says = (word: string) => tokens.has(word) || (tokens.has(`${word}s`) && !guide.keywords.includes(`${word}s`));
  let score = 0;
  for (const keyword of guide.keywords) {
    const word = typeof keyword === 'string' && !keyword.includes(' ');
    if (typeof keyword !== 'string' ? keyword.test(q) : word ? says(keyword) : q.includes(keyword)) score += word ? 2 : 3;
  }
  return score;
}

const guideAnswer = (guide: Guide, question: string, data: HomeData, now: number): Answer => ({
  title: guide.title,
  text: guide.summary,
  steps: guide.steps,
  safety: guide.safety,
  actions: guide.actions,
  source: `Guide: ${guide.title} · general guidance, not a diagnosis`,
  issue: { guide, question, context: issueContextFor(guide, question, data, now) },
});

/** The first screen's questions, for the house and for the car. A look-up is offered only when this home has its answer saved. */
export function suggestionsFor(data: HomeData, now: number, ai = false): { title: string; questions: string[] }[] {
  const open = withInfo(data.tasks.filter((t) => t.status === 'open'), now);
  const house = [
    ai && open.length > 0 && 'What should I do this weekend?',
    'There’s water leaking under the sink',
    !ai && open.some((i) => i.info.daysLeft <= 7) && 'What’s due this week?',
    coversFor(data, now).some((c) => c.record?.kind !== 'insurance') && 'Which warranties are ending soon?',
    shutoffLocation(data, 'water-shutoff') && 'Where is my water shutoff?',
    'The heat isn’t working',
    'My smoke alarm keeps chirping',
  ];
  const car = ['My car won’t start', 'A warning light came on', 'What do people forget to do on a car?'];
  return [
    { title: 'Around the house', questions: house.filter((q) => typeof q === 'string').slice(0, 3) },
    { title: 'Your car', questions: car },
  ];
}

/** What a job or a new thing costs, not how to do it. */
const PRICE_OF = /^(?!.*\b(worth|app|homebase)\b).*(\bhow much (does|do|would|will|is|are|to)\b|\b(what|how much)\b.*\bcosts?\b|\bcosts? (of|to)\b|\bestimate\b)/;
const ASKS = /^(who|what|whats|when|where|wheres|which|why|how|is|are|am|do|does|did|can|could|should|would|will|tell|show|find|help)\b/;

/**
 * The order dangers are looked for when a car is involved. Carbon monoxide first, since a car left
 * running makes the whole house sick. Then the car's own, then the house's, but only the ones that need
 * 911: a car that's leaking isn't a water leak.
 */
const CAR_FIRST = [...GUIDES.filter((g) => g.id === 'co-alarm'), ...CAR_GUIDES, ...GUIDES.filter((g) => g.id !== 'co-alarm' && isCriticalGuide(g))];

/** Everything a car question can get that isn't danger or already saved. */
function carHelp(question: string, typed: string, data: HomeData, now: number): Answer {
  const asked = asCar(question, data);
  const q = tidy(asked);
  // "Where's my car registration?" is a look-up, if it's there to find.
  const found = /^(where|wheres|find|look up|do (i|we) have)\b/.test(q) ? searchAnswer(question, data) : null;
  if (found?.steps) return { ...found, own: 'saved' };
  const guide = carGuideFor(asked);
  return (
    (PRICE_OF.test(q) ? carReply('how much') : null) ??
    carReply(asked) ??
    (guide && guideAnswer(guide, typed, data, now)) ??
    homeReply(question) ?? {
      text: `I don’t have an answer for that yet. ${ASKS.test(q) ? 'If something’s wrong with the car, say' : 'If it isn’t safe to drive, stop and have it towed. Say'} what it’s doing, like “grinds when I brake”.`,
      actions: ASKS.test(q) ? undefined : [{ label: 'Add it as a task', task: { name: asJobName(typed), kind: 'repair' } }],
      source: 'Homebase guides',
      unmatched: true,
    }
  );
}

export const LocalGuideProvider: AssistantProvider = {
  name: 'Homebase guides',
  async answer(message, data, now) {
    const typed = withoutHello(message);
    const question = spell(typed);
    const q = tidy(question);
    // Danger comes first: "I smell gas, what do I do next?" must not turn into a list of due tasks.
    const car = isCarQuestion(question, data);
    const asked = car ? tidy(asCar(question, data)) : q;
    const urgent = (car ? CAR_FIRST : GUIDES).find((guide) => guide.urgentWhen?.test(isCarGuide(guide) ? asked : question.toLowerCase()));
    if (urgent) return { ...guideAnswer(urgent, typed, data, now), own: 'danger' };
    const known = dangerReply(question) ?? commonReply(question, data, now, car);
    if (known) return known;
    const saved = (car ? carAnswer(question, data, now) : null) ?? savedAnswer(question, data, now);
    if (saved) return { ...saved, own: 'saved' };
    if (car) return carHelp(question, typed, data, now);
    if (PRICE_OF.test(q)) return guideAnswer(GUIDES.find((g) => g.id === 'project-estimate')!, typed, data, now);
    const home = homeReply(question);
    if (home) return home;

    const chore = CHORE.test(q);
    const { system, item } = chore ? {} : findSubject(question, data);
    const ranked = GUIDES.map((g) => ({ g, score: scoreGuide(g, question) + (system && g.systemKinds?.includes(system.kind) ? 3 + Number(g.id === kindGuide(system.kind)) / 2 : 0) }))
      .filter((r) => r.score >= (chore ? 4 : 1))
      .sort((a, b) => b.score - a.score);
    if (ranked.length) return guideAnswer(ranked[0].g, typed, data, now);
    // "Problem with my dishwasher" and "the doorbell stopped": a named machine, or anything that quit, gets the appliance guide.
    if (system?.kind === 'roof' || system?.kind === 'windows') return homeReply(system.kind === 'roof' ? 'problem with my roof' : 'problem with my window')!;
    if (system || item?.kind === 'appliance' || item?.kind === 'electronics' || (!chore && QUIT.test(q))) {
      return guideAnswer(GUIDES.find((g) => g.id === (system ? kindGuide(system.kind) : 'appliance'))!, typed, data, now);
    }
    const found = searchAnswer(question, data);
    if (found) return { ...found, own: 'saved' };
    return {
      text: 'I don’t have a guide for that yet. If anyone could be in danger, leave the home and call 911. If something’s broken, name it and say what it’s doing, like “dryer won’t start”.',
      actions: ASKS.test(q) ? undefined : [{ label: 'Add it as a task', task: { name: asJobName(typed), kind: 'repair' } }],
      source: 'Homebase guides',
      unmatched: true,
    };
  },
};

function kindGuide(kind: string): string {
  return kind === 'heating' ? 'no-heat' : kind === 'cooling' ? 'ac-not-cooling' : kind === 'water-heater' ? 'no-hot-water' : kind === 'electrical' ? 'power-out' : kind === 'plumbing' ? 'water-leak' : 'appliance';
}
