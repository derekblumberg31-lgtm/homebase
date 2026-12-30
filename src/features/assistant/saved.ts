import type { HomeData } from '../../data/store';
import type { HomeRecord, HomeSystem, Item, Property, RecordKind, SystemKind } from '../../data/types';
import { formatCurrency, formatDate, toDateInput } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { filterSizeSuggestion, findBuyRecord, parseBuyList } from '../buy/buyList';
import { aboutMiles } from '../cars/miles';
import { carMeant, isCar, namesCar } from '../cars/upkeep';
import { recommendationsFor } from '../home/insights';
import { isBelonging, SYSTEM_LIFESPAN } from '../property/labels';
import { coversFor, coversOf, endingWithin, endsText } from '../records/coverage';
import { contactsFor, policyFor, telHref, type ContactRole } from '../safety/safety';
import { searchHome } from '../search/search';
import { TROUBLE } from '../tasks/infer';
import { spentByYear } from '../tasks/spent';
import { annualCost, compareUrgency, countdownText, lastDoneKnown, withInfo, type TaskInfo } from '../tasks/taskMath';
import { isCarQuestion } from './carGuides';
import { TRADE_WORDS, type GuideAction } from './guides';
import { MONTHS, tidy } from './phrases';
import type { Answer } from './provider';

// Questions Homie answers from what this home has saved: its things, people, papers, jobs and costs.
// Each one checks what is being asked, not only that a word like "next" or "last" is in there.

// ---------- Matching words to what's saved ----------

/** One word for things that go by several, in a question and in a saved name. */
const ONE_WORD: [RegExp, string][] = [
  [/\brefrigerators?\b/g, 'fridge'],
  [/\b(clothes )?wash(ing|er) machines?\b/g, 'washer'],
  [/\bdish washer\b/g, 'dishwasher'],
  [/\b(hot )?water (heater|tank)s?\b/g, 'waterheater'],
  [/\bspace heater/g, 'spaceheater'],
  [/\bheat pump/g, 'heatpump'],
  [/\b(hvac|furnace|air|ac)( air)? filters?\b/g, 'airfilter filter'],
  [/\b(a\/c|air condition(er|ing)|central air|mini split)\b/g, 'ac'],
  [/\b(electrical|electric|breaker|fuse) (panel|box)\b/g, 'breakerpanel'],
  [/\btelevision\b/g, 'tv'],
  [/\brange hood\b/g, 'hood'],
  [/\b(range|cooktop)\b/g, 'stove'],
];
const plain = (text: string) => ONE_WORD.reduce((t, [from, to]) => t.replace(from, to), tidy(text));
const bare = (word: string) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);
const wordsOf = (text: string) => plain(text).split(' ').filter(Boolean).map(bare);

/** Words that ask, or name the paper or the work, but not the thing it's about. */
const ASKING = new Set(
  (
    'the for my our your an of to is are was were be been am where wheres find put keep kept leave left store stored what whats which when whens did do does doesnt im ive we you they me us it its this that these those there here and or on in at by with from about into off up out over under still any some all please can could would should will just ok hey have has had get got show see look open give tell need needs want know how who whos why long ago since ever already yet again last next time year month week day today old new age date number phone info details done make made much many both one use uses used take takes ' +
    'warranty warranties manual manuals receipt receipts invoice invoices document documents record records contractor contractors permit permits insurance policy policies inspection covered coverage end ends ending expire expires expired expiring renew renews soon left coming ' +
    'clean cleaned change changed replace replaced swap swapped test tested check checked flush flushed service serviced inspect inspected fix fixed repair repaired install installed built add lost ran run buy bought pay paid cost costs spend spent'
  ).split(' '),
);
const kept = (text: string) => text.split(' ').filter((w) => (w.length > 2 || w === 'ac' || w === 'tv') && !ASKING.has(w));
/** What a question is about, to compare with saved names. */
export const subjectOf = (question: string) => kept(plain(question)).map(bare);
/** The same words as they were typed, to say back. */
const asTyped = (question: string) => kept(tidy(question)).join(' ');

/** How many of the words are in the text, whole or as the start of one: "gutter" finds "gutters", "washer" doesn't find "dishwasher". */
function mentions(texts: (string | undefined)[], subject: string[]): number {
  const found = wordsOf(texts.filter(Boolean).join(' '));
  return subject.filter((w) => found.some((f) => f === w || (w.length > 3 && f.startsWith(w)))).length;
}
/** Most of the words, so "water bill" isn't the water heater. */
const isAbout = (texts: (string | undefined)[], subject: string[]) => mentions(texts, subject) * 2 > subject.length;

// ---------- Its systems and belongings ----------

/** A home system or a belonging. */
interface Thing {
  at: HomeSystem | Item;
  system?: HomeSystem;
  item?: Item;
}

const KIND: Partial<Record<SystemKind, RegExp>> = {
  heating: /\b(furnace|boiler|heatpump|heater|hvac|heating (system|unit))\b/,
  cooling: /\b(ac|heatpump|hvac|cooling (system|unit))\b/,
  'water-heater': /\b(waterheater|tankless)\b/,
  plumbing: /\bplumbing\b/,
  electrical: /\bbreakerpanel\b/,
  roof: /\broof\b/,
  windows: /\bwindows\b/,
  security: /\b(security|alarm) system\b/,
};
const MACHINE = /\b(fridge|freezer|dishwasher|washer|dryer|stove|oven|microwave|disposal|tv)s?\b/;
const kindNamed = (q: string) => (Object.keys(KIND) as SystemKind[]).find((kind) => KIND[kind]!.test(q));

/** The saved things a question names, best match only: "the garage fridge" beats "fridge". Two that match equally both count. */
export function findThings(question: string, data: HomeData): Thing[] {
  const q = plain(question);
  const asked = new Set(wordsOf(question));
  // A brand alone will do for "the Bosch", but "my LG washer" is not the LG fridge.
  const saysWhat = MACHINE.test(q) || Boolean(kindNamed(q));
  // "My car" is any of them, and a question about the house is about none.
  const aboutCar = isCarQuestion(question, data);
  const carScore = (item: Item) => (!aboutCar ? 0 : namesCar(question, item) ? 3 : Number(/\b(car|truck|van|suv|minivan|vehicle)s?\b/.test(q)));
  const score = ({ name, brand }: HomeSystem | Item, kind?: RegExp) => {
    const all = wordsOf(name);
    // The last word is what it is ("Bosch dishwasher", "Garage fridge"), and "Washer & dryer" is either one.
    const heads = name.replace(/\(.*?\)/g, ' ').split(/ and | [-–] |[&+/]/i).map((part) => wordsOf(part).filter((w) => /[a-z]{2}/.test(w)).at(-1));
    heads.push(MACHINE.exec(plain(name))?.[1]);
    const hits = all.filter((w) => asked.has(w)).length;
    const whole = all.length > 0 && hits === all.length;
    const ofBrand = Boolean(brand) && ` ${q} `.includes(` ${plain(brand!)} `);
    return whole || heads.some((w) => w && asked.has(w)) || kind?.test(q) || (ofBrand && !saysWhat) ? 1 + hits + Number(whole) + Number(ofBrand) : 0;
  };
  const scored = [
    ...data.systems.map((system) => ({ thing: { at: system, system }, score: score(system, KIND[system.kind]) })),
    ...data.items.filter((i) => i.kind !== 'key').map((item) => ({ thing: { at: item, item }, score: isCar(item) ? carScore(item) : score(item) })),
  ];
  const best = Math.max(1, ...scored.map((s) => s.score));
  return scored.filter((s) => s.score === best).map((s) => s.thing);
}

const linkOf = ({ at, system }: Thing): Record<string, string> => ({ [system ? 'systemId' : 'itemId']: at.id });
const pageOf = ({ at, system }: Thing) => `/property/${system ? 'systems' : 'items'}/${at.id}`;
const age = (years: number) => (years < 1 ? 'less than a year old' : `about ${plural(years, 'year')} old`);
const LABEL_HINT = ' It’s usually on a label inside the door, on the back or near the base.';

interface Fact {
  asks: RegExp;
  /** Finishes "You haven’t saved…". */
  missing: string;
  hint?: string;
  /** Also asked of a car, always or only once it's saved. Its VIN, mileage and jobs are in carAnswers.ts. */
  car?: 'always' | 'once saved';
  of: (thing: Thing, data: HomeData, now: Date) => string | undefined;
}

const FACTS: Fact[] = [
  { asks: /\bserial\b/, missing: 'its serial number', hint: LABEL_HINT, of: ({ at }) => at.serial && `Serial number: ${at.serial}.` },
  {
    asks: /\bmodel\b|\b(what|which) (brand|make|kind|type)\b|\bwho (makes|made)\b|\bbrand (is|of|name)\b/,
    missing: 'its brand and model',
    hint: LABEL_HINT,
    of: ({ at }) => (at.brand || at.model ? `${[at.brand, at.model].filter(Boolean).join(' ')}.` : undefined),
  },
  {
    asks: /\bwhat (did|do) (i|we) pay\b|\bwhat did (my|our|the)\b.*\bcost\b|\bhow much (did|was|were|is (my|our))\b(?!.*\bspend\b)|\b(price|worth|value)\b/,
    missing: 'what it cost',
    car: 'once saved',
    of: ({ system, item }, data) => {
      const receipt = data.records.find((r) => (r.kind === 'receipt' || r.kind === 'invoice') && r.amount !== undefined && (system ? r.systemId === system.id : r.itemId === item?.id));
      if (receipt) return `${receipt.title}: ${formatCurrency(receipt.amount!)}.`;
      return item?.value === undefined ? undefined : `You valued it at ${formatCurrency(item.value)}.`;
    },
  },
  {
    // "When did it last get serviced?" is about its history, not its age.
    asks: /^(?!.*\b(last|serviced|cleaned|changed|replaced|checked|flushed|tested|repaired|fixed)\b).*(\b(how old|what year|age of)\b|\bwhen (was|were|did)\b.*\b(buy|bought|get|got|install|installed|put in|purchased?)\b|\b(is|are) (my|our|the) .*\bold\b)/,
    missing: 'when you got it',
    car: 'always',
    of: ({ system, item }, _data, now) => {
      if (system?.installYear) {
        const life = SYSTEM_LIFESPAN[system.kind];
        return `${system.name} was installed in ${system.installYear}, so it’s ${age(now.getFullYear() - system.installYear)}.${life ? ` These usually last around ${life} years.` : ''}`;
      }
      if (item?.car) {
        // A car is as old as its model year, whenever it was bought.
        const model = Number(/^\d{4}/.exec(item.name)?.[0]);
        return [model && `It’s a ${model} model, so it’s ${age(now.getFullYear() - model)}.`, item.purchaseDate && `Bought ${formatDate(item.purchaseDate)}.`].filter(Boolean).join(' ') || undefined;
      }
      if (!item?.purchaseDate) return undefined;
      const [year, month, day] = item.purchaseDate.split('-').map(Number);
      const hadBirthday = now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
      return `Bought ${formatDate(item.purchaseDate)}, so it’s ${age(now.getFullYear() - year - Number(!hadBirthday))}.`;
    },
  },
  {
    asks: /^(where is|wheres|where are|which room|where did (i|we) (put|leave|store|keep)|where do (i|we) (keep|store))\b/,
    missing: 'where it is',
    of: ({ at, system }, data) => {
      const place = system?.location || data.rooms.find((r) => r.id === at.roomId)?.name;
      return place && `You saved: ${place}.`;
    },
  },
];

/** Advice on what to buy, or a part of it, isn't a look-up. */
const NOT_A_FACT = /\b(should|best|good|recommend|worth (it|\w+ing)|buy a|a new|filters?|bulbs?|batter(y|ies)|parts?|paint|salt|button|reset|switch|valve|pilot)\b/;

/** "What’s the model number of my furnace?", "When did we buy the fridge?", "Where is the drill?" */
function factAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const fact = FACTS.find((f) => f.asks.test(q));
  if (!fact || TROUBLE.test(q) || NOT_A_FACT.test(q)) return null;
  const things = findThings(question, data);
  if (!things.length) {
    const named = plain(question);
    if (!MACHINE.test(named) && !kindNamed(named)) return null;
    return {
      text: 'You haven’t added that yet. Save it with its brand, model and date, and I can look it up next time.',
      source: 'Your home',
      actions: [
        { label: 'Open Home Systems', href: '/property/systems' },
        { label: 'Open Home Inventory', href: '/property/inventory' },
      ],
    };
  }
  const answers = things.slice(0, 4).map((thing) => ({ thing, text: fact.of(thing, data, new Date(now)) }));
  if (fact.car !== 'always' && things.some(({ item }) => item?.car) && (!fact.car || answers.some(({ text }) => !text))) return null;
  if (answers.length > 1) {
    return {
      text: 'More than one matches:',
      steps: answers.map(({ thing, text }) => `${thing.at.name}: ${text ?? 'not saved yet.'}`),
      source: 'Your home',
      actions: answers.slice(0, 2).map(({ thing }) => ({ label: `Open ${thing.at.name}`, href: pageOf(thing) })),
    };
  }
  const [{ thing, text }] = answers;
  return {
    title: thing.at.name,
    text: text ?? `You haven’t saved ${fact.missing} yet.${fact.hint ?? ''}`,
    source: thing.system ? 'Home Systems' : 'Home Inventory',
    actions: [text ? { label: `Open ${thing.at.name}`, href: pageOf(thing) } : { label: 'Add it', href: `${pageOf(thing)}?edit=1` }],
  };
}

/** "How long does a roof last?", "When should the furnace be replaced?" */
function lifespanAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  if (!/\bhow long (do|does|will|should|can)\b.*\blast\b|\blife ?span\b|\blife expectancy\b|\bwhen (should|do|does|will)\b.*\b(replac\w*|wear out|give out)\b|^(my|our|the)\b.*\bis\b.*\byears old$/.test(q) || /\b(filters?|batter\w*|bulbs?|alarms?|detectors?|food)\b/.test(q)) return null;
  const named = plain(question);
  const kind = kindNamed(named);
  const life = kind && SYSTEM_LIFESPAN[kind];
  const typical = life ? `Most last around ${life} years.` : MACHINE.test(named) ? 'Most fridges, washers, dryers and dishwashers last 9 to 13 years.' : undefined;
  if (!typical) return null;
  const yours = data.systems.filter((s) => s.kind === kind && s.installYear).slice(0, 2);
  return {
    text: [typical, ...yours.map((s) => `${s.name} was installed in ${s.installYear}, so it’s ${age(new Date(now).getFullYear() - s.installYear!)}.`), 'Wear matters more than age, so have it looked at once it’s past halfway.'].join(' '),
    source: 'Homebase guides · typical, not a promise',
    actions: [{ label: 'See what will need replacing', href: '/property/replacements' }],
  };
}

const HOME_FACTS: { asks: RegExp; missing: string; of: (home: Property, year: number) => string | 0 | undefined }[] = [
  {
    asks: /\bhow old\b.*\b(house|home|place|building)\b|\b(house|home|place|building)\b.*\bbuilt\b|\bage of (the|my|our) (house|home)\b|\byear built\b/,
    missing: 'when your home was built',
    of: ({ yearBuilt: built }, year) => built && `Your home was built in ${built}, so it’s ${age(year - built)}.${year - built >= 40 ? ' Homes this age are worth a wiring, plumbing and roof check if you haven’t had one recently.' : ''}`,
  },
  { asks: /\b(square (feet|foot|footage)|sq ?ft)\b.*\b(house|home|place|have)\b|\bhow (big|large) is (my|our|the) (house|home|place)\b|\bmy square footage\b/, missing: 'how big your home is', of: ({ squareFeet: feet }) => feet && `Your home is ${feet.toLocaleString('en-US')} square feet.` },
  { asks: /^how many bed ?rooms\b/, missing: 'how many bedrooms you have', of: ({ bedrooms: n }) => n && `You have ${plural(n, 'bedroom')}.` },
  { asks: /^how many bath ?rooms\b/, missing: 'how many bathrooms you have', of: ({ bathrooms: n }) => n && `You have ${plural(n, 'bathroom')}.` },
  { asks: /^(whats|what is|show me) (my|our|the) (home |house )?address\b/, missing: 'your address', of: ({ address }) => address && `You saved: ${address}` },
];

/** "How old is my house?", "What’s our square footage?" */
function homeAnswer(question: string, data: HomeData, now: number): Answer | null {
  const fact = HOME_FACTS.find((f) => f.asks.test(tidy(question)));
  if (!fact) return null;
  const text = data.property && fact.of(data.property, new Date(now).getFullYear());
  return { text: text || `You haven’t saved ${fact.missing} yet.`, source: 'Home details', actions: [{ label: text ? 'Open home details' : 'Add it', href: '/property/details' }] };
}

const linesOf = (notes?: string) => (notes ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/** Paint, bulbs, filters, a car's tire size: what's written on What to buy, in a car's or a room's notes, or in a household note. */
function notedAnswer(question: string, data: HomeData): Answer | null {
  const q = tidy(question);
  if (!/^(what|whats|which)\b(?!.*\b(should|best|recommend|goes|cost)\b).*\b(sizes?|colou?rs?|paint|bulbs?|batter(y|ies)|filters?|oil|plates?)\b/.test(q)) return null;
  const color = /\bcolou?rs?\b/.test(q);
  const about = [...new Set([...subjectOf(question).filter((w) => !/^(size|colou?r|kind|type|air|license)$/.test(w)), ...(color ? ['paint'] : [])])];
  const list = findBuyRecord(data.records);
  const lines = [
    ...parseBuyList(list?.notes).flatMap(({ label, value }) => (value ? [{ text: `${label}: ${value}`, on: label, name: 'What to buy', href: '/property/buy' }] : [])),
    ...data.items.filter(isCar).flatMap((c) => linesOf(c.notes).map((line) => ({ text: `${c.name}: ${line}`, on: `${c.name} car ${line}`, name: c.name, href: `/property/items/${c.id}` }))),
    ...data.rooms.flatMap((r) => linesOf(r.notes).map((line) => ({ text: `${r.name}: ${line}`, on: `${r.name} ${line}`, name: r.name, href: `/property/rooms/${r.id}` }))),
    ...data.records.flatMap((r) => (r.kind === 'note' && r !== list ? linesOf(r.notes).map((line) => ({ text: line, on: `${r.title} ${line}`, name: r.title, href: `/records/${r.id}` })) : [])),
  ].filter((line) => about.length && isAbout([line.on], about) && !/code|password|\bpin\b|combination/i.test(line.text));
  if (lines.length) {
    return {
      text: lines.length === 1 ? lines[0].text : 'What you’ve saved:',
      steps: lines.length === 1 ? undefined : lines.slice(0, 4).map((line) => line.text),
      source: 'Your home',
      actions: [...new Map(lines.map((line) => [line.href, { label: `Open ${line.name}`, href: line.href }])).values()].slice(0, 2),
    };
  }
  if (isCarQuestion(question, data)) {
    // Only the owner knows these. The car's oil and filters have general advice further on.
    const car = carMeant(question, data.items);
    const action = car ? { label: 'Add it', href: `/property/items/${car.id}?edit=1` } : { label: 'Open my cars', href: '/property/cars' };
    return color || /\bplates?\b/.test(q) ? { title: car?.name, text: 'You haven’t saved that yet. Put it in the car’s notes, and you’ll have it with you.', source: 'Your cars', actions: [action] } : null;
  }
  const size = about.includes('filter') && !about.some((w) => /^(water|fridge)$/.test(w)) && filterSizeSuggestion(data.systems);
  if (size) return { text: `Your heating or cooling notes say ${size}.`, source: 'Home Systems', actions: [{ label: 'Open Home Systems', href: '/property/systems' }] };
  // Only the homeowner knows this one. A filter or bulb has general advice further on.
  return color ? { text: 'You haven’t saved that color yet. Put it in What to buy, and you’ll have it with you in the store.', source: 'Your home', actions: [{ label: 'Open What to buy', href: '/property/buy' }] } : null;
}

// ---------- People and lists ----------

const PEOPLE: [string, string, ContactRole?][] = [
  ['plumber', 'plumber', 'plumber'],
  ['electrician', 'electrician', 'electrician'],
  ['hvac(?: (?:company|technician|tech|guy|person|contractor))?|(?:heating|furnace|ac) (?:company|technician|tech|guy|person|contractor)', 'heating and cooling company', 'hvac'],
  ['mechanic|(?:auto|car)(?:motive)? (?:shop|repair shop|mechanic|dealer|dealership)|(?:repair|body|tire) shop|dealer(?:ship)?', 'mechanic', 'mechanic'],
  ['(?:car|auto|truck|vehicle) (?:insurer|insurance)(?: (?:company|agent|agency|policy))?', 'car insurer', 'car-insurer'],
  ['insurer|(?:home )?insurance(?: (?:company|agent|agency|policy))?', 'home insurer', 'insurer'],
  ['(?:gas|electric|electricity|power|water|utility) company', ''],
  ['roofer|handyman|locksmith|painter|landscaper|gardener|exterminator|carpenter|cleaner|contractor', ''],
];
const ASKS_FOR =
  '^(?:please |can you |could you )?(?:call|phone|ring|text|email|contact|whos|who is|whats|what is|show me|give me|look up|find|(?:i|we) (?:need|want)(?: to (?:call|phone|contact|reach|get))?|do (?:i|we) have)(?: up)?(?: (?:a|an|the|my|our|saved|good|local))* ';

const ASKS_END = '(?: (?:phone|contact|name|number|info|details|please|now|asap|today))*$';

function contactCard(person: HomeRecord, ...more: GuideAction[]): Answer {
  const tel = telHref(person.phone)?.slice(4);
  return {
    title: person.title,
    text: [person.vendor, person.phone ?? 'No phone number saved yet'].filter(Boolean).join(' · '),
    source: 'Your records',
    actions: [...(tel ? [{ label: `Call ${person.title}`, tel }] : []), { label: `Open ${person.title}`, href: `/records/${person.id}` }, ...more],
  };
}

/** "Call Northside", "What’s Reyes’ number?" An insurer or a maker has no card of its own, so theirs comes from a policy or warranty. */
function personNamed(q: string, data: HomeData): HomeRecord | undefined {
  const words = subjectOf(new RegExp(`${ASKS_FOR}(.+?)${ASKS_END}`).exec(q)?.[1] ?? '');
  // "I need plumbing" names a trade, not a company.
  if (words.every((w) => Object.values(TRADE_WORDS).some((trade) => trade.test(w)))) return undefined;
  const reach = /\b(call|phone|ring|text|email|contact|number)\b/.test(q);
  const named = (r: HomeRecord) => mentions(r.kind === 'contractor' ? [r.title, r.vendor] : [r.vendor], words) === words.length;
  return data.records.find((r) => r.kind === 'contractor' && named(r)) ?? data.records.find((r) => reach && r.phone && named(r));
}

/** "What’s the plumber’s number?", "Call my electrician", "I need a plumber". Finding a new one has its own answer. */
function contactAnswer(question: string, data: HomeData): Answer | null {
  const q = tidy(question);
  for (const [words, label, role] of PEOPLE) {
    const noun = new RegExp(`(?:${ASKS_FOR}(${words})s?${ASKS_END})|^(?:(?:the|my|our) )?(${words})s? (?:phone )?number$`).exec(q)?.slice(1).find(Boolean);
    if (!noun) continue;
    const who = label || noun;
    const people = role ? contactsFor(data, role) : data.records.filter((r) => r.kind === 'contractor' && (noun === 'contractor' || [r.vendor, r.title, r.notes].join(' ').toLowerCase().includes(noun)));
    const [person] = people;
    // Nobody keeps "a good gas company": the general reply says where its number is.
    if (!person && noun.endsWith('company') && !role) return null;
    if (!person) {
      const one = `${/^[aeiou]/.test(who) ? 'an' : 'a'} ${who}`;
      return {
        text: `You haven’t saved ${one} yet. Save the one you trust, and the number is here when you need it.`,
        source: 'Your records',
        actions: [{ label: `Save ${one}`, href: role?.endsWith('insurer') ? '/records?new=insurance' : `/records?new=contractor&vendor=${encodeURIComponent(who[0].toUpperCase() + who.slice(1))}` }],
      };
    }
    return contactCard(person, ...(people.length > 1 && !role?.endsWith('insurer') ? [{ label: 'See all contractors', href: '/records?show=contractors' }] : []));
  }
  const person = personNamed(q, data);
  return person ? contactCard(person) : null;
}

const titles =
  (...kinds: RecordKind[]) =>
  (data: HomeData) =>
    data.records.filter((r) => kinds.includes(r.kind)).map((r) => r.title);

const LISTS: { words: string; name: string; one: string; href: string; of: (data: HomeData, now: number) => string[] }[] = [
  { words: 'warranties', name: 'warranties', one: 'warranty', href: '/records?show=warranties', of: (data, now) => coversFor(data, now).map((c) => c.title) },
  { words: 'receipts|invoices', name: 'receipts', one: 'receipt', href: '/records?show=paperwork', of: titles('receipt', 'invoice') },
  { words: 'manuals', name: 'manuals', one: 'manual', href: '/records?show=paperwork', of: titles('manual') },
  { words: 'contractors', name: 'contractors', one: 'contractor', href: '/records?show=contractors', of: titles('contractor') },
  { words: 'notes', name: 'notes', one: 'note', href: '/records?show=notes', of: titles('note') },
  { words: 'appliances', name: 'appliances', one: 'appliance', href: '/property/inventory', of: (data) => data.items.filter((i) => i.kind === 'appliance').map((i) => i.name) },
  { words: 'things|belongings|items|inventory|stuff', name: 'belongings', one: 'belonging', href: '/property/inventory', of: (data) => data.items.filter(isBelonging).map((i) => i.name) },
  { words: 'cars|vehicles', name: 'cars', one: 'car', href: '/property/cars', of: (data) => data.items.filter((i) => i.car).map((i) => i.name) },
  { words: '(?:home )?systems', name: 'home systems', one: 'home system', href: '/property/systems', of: (data) => data.systems.map((s) => s.name) },
  { words: 'keys', name: 'keys', one: 'key', href: '/property/keys', of: (data) => data.items.filter((i) => i.kind === 'key').map((i) => i.name) },
  { words: 'rooms', name: 'rooms', one: 'room', href: '/property/rooms', of: (data) => data.rooms.map((r) => r.name) },
];
const ASKS_LIST = '^(?:please |can you )?(?:show|list|see|open|view|what|which|how many|do (?:i|we) have)(?: (?:me|all|of|any|my|our|the|saved))* ';

/** "Show me my receipts", "What appliances do I have?" */
function listAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const list = LISTS.find(({ words }) => new RegExp(`${ASKS_LIST}(?:${words})(?: (?:do|did|have|has|i|we|saved|got|here))*$`).test(q));
  if (!list) return null;
  const names = list.of(data, now);
  const actions = [{ label: `Open ${list.name}`, href: list.href }];
  if (!names.length) return { text: `You haven’t saved any ${list.name} yet.`, source: 'Your home', actions };
  return { title: `${names.length} ${names.length === 1 ? list.one : list.name}`, text: names.length > 6 ? 'The first six:' : 'What you’ve saved:', steps: names.slice(0, 6), source: 'Your home', actions };
}

// ---------- Papers and warranties ----------

const PAPERS: [RegExp, string, RecordKind[]][] = [
  [/\bwarrant(y|ies)\b|\b(is|are) .*\bstill covered\b/, 'warranty', ['warranty', 'insurance']],
  [/\bmanuals?\b/, 'manual', ['manual']],
  [/\b(receipt|invoice)s?\b/, 'receipt', ['receipt', 'invoice']],
  [/\bpermits?\b/, 'permit', ['permit']],
  [/\binspection\b/, 'inspection report', ['inspection']],
  [/\bcontractors?\b|^who (did|installed|built|painted)\b/, 'contractor', ['contractor']],
];
const LOOKS_UP = /\b(find|where|wheres|which|who|whos|show|have|has|look up|get|see|open|pull up|need|when|under|still|lost)\b/;
/** "Dishwasher manual", "Receipt for the fridge": just the thing's name. */
const ONLY_NAMES_IT = /^(the |my |our )?((\w+ ){1,4}(warranty|manual|receipt|invoice|permit)|(warranty|manual|receipt|invoice|permit) (for|of|on) (\w+ ?){1,5})$/;

/** "Find the warranty for my water heater", "Where’s the dishwasher manual?", "Is the fridge still under warranty?" */
function paperAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const [, noun, kinds] = PAPERS.find(([asks]) => asks.test(q)) ?? [];
  const subject = subjectOf(question);
  if (!noun || !kinds || !subject.length || TROUBLE.test(q) || !(LOOKS_UP.test(q) || ONLY_NAMES_IT.test(q)) || /^(how|should|can|could|why|do i need)\b|\bneed\b.*\bpermits?\b|\bpermits?\b.*\bneed\b|\b(worth|extended|void\w*|claims?|best)\b/.test(q)) return null;
  const things = findThings(question, data);
  const today = toDateInput(new Date(now));
  const papers = data.records
    .filter((r) => kinds.includes(r.kind))
    .map((r) => {
      const on = [...data.systems, ...data.items].find((x) => x.id === r.systemId || x.id === r.itemId);
      return { r, score: things.some(({ at }) => at.id === on?.id) ? subject.length + 1 : mentions([r.title, r.vendor, r.notes, on?.name, on?.brand, on?.model], subject) };
    })
    .filter((x) => x.score * 2 > subject.length)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r)
    .slice(0, 4);
  const covers = coversFor(data, now);
  if (papers.length) {
    // A warranty saved without a date can have one on its system.
    const endOf = (r: HomeRecord) => covers.find((c) => c.record?.id === r.id)?.ends ?? r.expiresAt;
    return {
      title: papers.length === 1 ? papers[0].title : `${papers.length} matching records`,
      text: papers.length === 1 ? 'Here’s what you saved:' : 'Best match first:',
      steps: papers.map((r) => {
        const ends = endOf(r);
        return [r.title, ends ? `${ends < today ? 'ended' : 'ends'} ${formatDate(ends)}` : null, r.vendor, r.phone].filter(Boolean).join(' · ');
      }),
      source: 'Your records',
      actions: papers.slice(0, 2).map((r) => ({ label: `Open ${r.title}`, href: `/records/${r.id}` })),
    };
  }
  // "Who did the furnace tune-up?" The job itself says, once it's logged.
  const job = /^who did\b/.test(q) ? lastJob(question, data) : undefined;
  if (job) return jobAnswer(job);
  // A car's inspection is a date to renew, not a report.
  if (noun === 'inspection report' && isCarQuestion(question, data)) return null;
  const [thing] = things;
  // The end date may be kept on the system itself, with no record.
  const [cover] = noun === 'warranty' && thing ? coversOf(covers, linkOf(thing)) : [];
  if (cover) return { title: cover.title, text: `${endsText(cover)}.`, source: 'Home Systems', actions: [{ label: `Open ${thing.at.name}`, href: cover.to }] };
  return {
    text: `I couldn’t find ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun} that mentions “${asTyped(question)}”.${noun === 'contractor' ? ' Save who you used, and I’ll know next time.' : ' If you have it on paper, snap a photo and save it in Records.'}`,
    source: 'Your records',
    actions: [{ label: `Add ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`, href: `/records?${new URLSearchParams({ new: kinds[0], ...(things.length === 1 ? linkOf(thing) : {}) })}` }],
  };
}

/** "Which warranties are ending soon?", "When does my insurance renew?" */
function endingAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const policy = /\b(insurance|policy)\b/.test(q);
  const ends = /\b(end|ends|ending|expir\w*|renew\w*|run(s|ning)? out|left|soon|due)\b/.test(q);
  const named = policy || /\bwarrant(y|ies)\b/.test(q);
  if (!(named && ends) && !/^((any|my|our|the|home|saved) )*(warrant(y|ies)|insurance|policy)( policy)?$/.test(q) && !/^(what|whats|which|anything|does anything|is anything)\b.*\bexpir/.test(q)) return null;
  const covers = coversFor(data, now);
  if (policy) {
    const car = isCarQuestion(question, data);
    const one = car ? 'car' : /\b(home|house|homeowners?|renters?)\b/.test(q) ? 'home' : undefined;
    const policies = covers.filter((c) => c.record?.kind === 'insurance' && (!one || policyFor(c.record, data)[one]));
    return policies.length
      ? { text: policies.length === 1 ? 'Your policy:' : 'Your policies:', steps: policies.map((c) => `${c.title}: ${endsText(c).replace('End', 'end')}`), source: 'Your records', actions: [{ label: `Open ${policies[0].title}`, href: policies[0].to }] }
      : { text: `You haven’t saved your ${car ? 'car' : 'home'} insurance yet. Add it with its end date and Homebase reminds you before it runs out.`, source: 'Your records', actions: [{ label: 'Add my insurance', href: '/records?new=insurance' }] };
  }
  if (!covers.length) {
    return { text: 'You haven’t saved any warranties yet. Add one with its end date and Homebase reminds you two months before it runs out.', source: 'Your records', actions: [{ label: 'Add a warranty', href: '/records?new=warranty' }] };
  }
  const ending = endingWithin(data, now, 90);
  const actions = [{ label: 'Open my warranties', href: '/records?show=warranties' }];
  return ending.length
    ? { title: `${ending.length} ending in the next 90 days`, text: 'Check what’s covered before they end:', steps: ending.map((c) => `${c.title}: ends ${formatDate(c.ends)}`), source: 'Your records', actions }
    : { text: 'No warranties end in the next 90 days.', source: 'Your records', actions };
}

// ---------- Jobs, history and costs ----------

const openTasks = (data: HomeData, now: number) => withInfo(data.tasks.filter((t) => t.status === 'open'), now).sort(compareUrgency);
/** "in 1 week", "tomorrow", "3 days over". */
export const whenDue = (info: TaskInfo) => (info.daysLeft > 1 ? `in ${countdownText(info)}` : countdownText(info).toLowerCase());
/** What a job was done on, to match against a question. "The car" finds the CR-V, and so does "the CRV". */
function thingName(data: HomeData, row: { systemId?: string; itemId?: string }) {
  const item = data.items.find((x) => x.id === row.itemId);
  return item?.car ? `${item.name} ${item.name.replace(/-/g, '')} car` : (data.systems.find((x) => x.id === row.systemId) ?? item)?.name;
}

const ASKS_WHEN_DONE = /^(when (did|was|were|have|has)|when(s| is) the last|how long (ago|since|has it been)|((whats|what is|what was) )?(the )?last time (i|we|someone|(the|my|our)\b.*\b(was|were|got))\b|who (last )?(did|\w+ed)\b|(have|has|did) (i|we|anyone|someone|the|my|our)\b.*\b(ever|already|yet|before|been \w+ed|(this|last) (week|month|year|spring|summer|fall|winter))\b)/;
const JOB_VERB = /\b(last|done|clean|chang|replac|swap|test|check|flush|servic|inspect|fix|repair|paint|seal)/;

interface DoneJob {
  title: string;
  date: string;
  provider?: string;
  cost?: number;
}

/** The finished job a question is about: the best match, then the latest. */
function lastJob(question: string, data: HomeData): DoneJob | undefined {
  const subject = subjectOf(question);
  const verb = /\b(clean|chang|replac|swap|test|check|flush|servic|inspect|fix|repair|paint|seal)/.exec(tidy(question))?.[1];
  return [
    ...data.serviceEvents.map((e) => ({ title: e.title, date: e.date, provider: e.provider, cost: e.cost, texts: [e.title, e.notes, e.provider, thingName(data, e)] })),
    // A repeating job can know when it was last done with nothing in the history.
    ...data.tasks.filter((t) => t.recurring && lastDoneKnown(t)).map((t) => ({ title: t.name, date: t.lastDoneAt, provider: undefined, cost: undefined, texts: [t.name, t.location, thingName(data, t)] })),
  ]
    .filter((job) => isAbout(job.texts, subject))
    .map((job) => ({ ...job, score: mentions(job.texts, subject) + Number(Boolean(verb && job.title.toLowerCase().includes(verb))) }))
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))[0];
}

const OPEN_HISTORY = [{ label: 'Open Service history', href: '/records/service-history' }];
const jobAnswer = ({ title, date, provider, cost }: DoneJob): Answer => ({
  text: `${title} was last done on ${formatDate(date)}${provider ? ` by ${provider}` : ''}${cost ? `, for ${formatCurrency(cost)}` : ''}.`,
  source: 'Service history',
  actions: OPEN_HISTORY,
});

/** "When were the gutters last cleaned?", "Who serviced the furnace?", "Have I ever tested the sump pump?" */
function historyAnswer(question: string, data: HomeData): Answer | null {
  const q = tidy(question);
  if (!ASKS_WHEN_DONE.test(q) || !JOB_VERB.test(q) || !subjectOf(question).length) return null;
  const job = lastJob(question, data);
  return job
    ? jobAnswer(job)
    : { text: `I don’t see “${asTyped(question)}” in your Service history yet. Mark the task done next time and it’ll be recorded.`, source: 'Service history', actions: OPEN_HISTORY };
}

const ASKS_OVERVIEW =
  /^(what needs? (doing|attention|work|fixing)|what should (i|we) (fix|do|start with|tackle) first|(whats|what is) wrong with (my|the|our) (house|home)|(hows|how is) (my|the|our) (house|home)( doing)?|(my |home |house )*(maintenance )?checklist|(give me )?(a |some |any )?(home |maintenance )*tips?|what (should|do|can) (i|we) (need to )?do (this|every|each|in( the)?) (winter|spring|summer|fall|autumn|season|month))$/;

/** "What should I maintain this month?", "What are this season’s jobs?", "What needs attention?" */
function monthAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const asks = /\b(maintain|maintenance|upkeep|look after|take care of|work on|seasonal|this seasons?)\b/.test(q) && /\b(month|monthly|season\w*|now|soon|should)\b/.test(q);
  if (!ASKS_OVERVIEW.test(q) && (!asks || !/^(what|whats|which|any|anything|is there|show|list|give|tell|seasonal|maintenance|upkeep|this|monthly)\b/.test(q) || /\b(cost\w*|spen[dt]\w*|budget|save|warrant\w*|due|overdue)\b/.test(q))) return null;
  const open = openTasks(data, now);
  const year = new Date(now).getFullYear();
  const due = open.filter((i) => i.info.daysLeft <= 31);
  const seasonal = recommendationsFor(data, now);
  const aging = data.systems.filter((s) => s.installYear && year - s.installYear >= (SYSTEM_LIFESPAN[s.kind] ?? 99));
  const steps = [
    ...due.slice(0, 6).map((i) => `${i.task.name}: ${whenDue(i.info)}`),
    ...seasonal.slice(0, 3).map((r) => `${r.title} (seasonal): ${r.why}`),
    ...aging.map((s) => `${s.name} is ${year - s.installYear!} years old. Book an inspection before it fails.`),
  ];
  if (steps.length === 0) {
    return {
      text: open.length
        ? `Nothing needs you this month. The next job is ${open[0].task.name}, due ${formatDate(open[0].info.dueDate)}.`
        : 'You don’t have any tasks yet. Start with your HVAC filter, smoke alarms and gutters, and I’ll keep track of when each is due.',
      source: 'Your tasks and this season’s checklist',
      actions: [{ label: open.length ? 'Open Tasks' : 'Add a maintenance reminder', href: open.length ? '/tasks' : '/tasks?new=1&kind=maintenance' }],
    };
  }
  return {
    title: 'This month at home',
    text: due.length ? `${due.length} ${due.length === 1 ? 'task is' : 'tasks are'} due in the next month${seasonal.length ? ', plus a few seasonal jobs' : ''}:` : 'Nothing on your list is due, but these are worth doing this season:',
    steps,
    source: 'Your tasks, systems and this season’s checklist',
    actions: [{ label: 'Open Tasks', href: '/tasks' }, ...(seasonal.length ? [{ label: 'See seasonal jobs', href: '/property/season' }] : [])],
  };
}

/** Asking for the list of jobs. "Next to the sink", "due to a leak" and "what to do about ants" are not. */
const ASKS_DUE = [
  /^(what|whats|which|when|whens|is|are|anything|any|do|does|how|show|list|tell|give|my|the|our|overdue|due|past)\b.*\b(over)?due\b(?! to\b)|^(over)?due\b/,
  /\b(whats|what is|what comes|anything|something) (coming up|next(?! to\b)|left( to do)?|upcoming)\b/,
  /\b(next|upcoming) (task|job|chore|reminder)s?\b/,
  /^(show( me)? |open |see |list )?(my |the |our )?(tasks?|to ?dos?|to ?do list|jobs|chores|reminders|schedule)( for)?( today| tomorrow| this week| this month| list)?$/,
  /^(what|which|any|how many|do (i|we) have( any)?) ((open|overdue|upcoming|other|more) )*(tasks|jobs|chores)( (do|are|have|due|left|today|this|that|need|on)\b.*)?$/,
  /^what (do (i|we) (need|have) to do( around the house| at home)?( today| tomorrow| this (week|weekend|month))?|(should|can) (i|we) do( around the house| at home)? (today|tomorrow|this (week|weekend|month)))$/,
  /\banything (i|we) (need|have|should) (to )?do\b/,
];
/** Words about the list itself, or a time, left over once the asking words are gone. */
const LIST_WORDS = /^(due|overdue|mile|until|till|past|task|job|chore|reminder|todo|list|schedule|upcoming|something|anything|else|thing|stuff|tomorrow|tonight|weekend|house|home|around|january|february|march|april|may|june|july|august|september|october|november|december)$/;

/** "What’s due this week?", "Is the gutter cleaning due?" */
function dueAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  // "How many miles until my next oil change?" is about a job on the list, or not about the list at all.
  const next = /^(when|whens|how (long|soon|many (more )?miles))\b.*\b(next|until|till|before)\b/.test(q);
  if ((!next && !ASKS_DUE.some((asks) => asks.test(q))) || /\bwarrant/.test(q)) return null;
  const open = openTasks(data, now);
  const subject = subjectOf(question).filter((w) => !LIST_WORDS.test(w));
  const actions = [{ label: 'Open Tasks', href: '/tasks' }];
  if (subject.length) {
    const about = open.filter(({ task }) => isAbout([task.name, task.location, thingName(data, task)], subject));
    if (about.length) {
      const [{ task, info }] = about;
      const car = task.byMiles && data.items.find((i) => i.id === task.itemId)?.car;
      return {
        title: about.length === 1 ? task.name : undefined,
        text: about.length === 1 ? `${info.daysLeft < 0 ? 'Was due' : 'Due'} ${formatDate(info.dueDate)}, ${whenDue(info)}.${car ? ` That’s at ${aboutMiles(car, toDateInput(info.dueDate))}.` : ''}` : 'Soonest first:',
        steps: about.length === 1 ? undefined : about.slice(0, 8).map((i) => `${i.task.name}: ${whenDue(i.info)}`),
        source: 'Your tasks',
        actions: about.length === 1 ? [{ label: 'Open it', href: `/tasks/${task.id}` }] : actions,
      };
    }
    if (next) return null;
    if (/^(when|whens|is|are|my|the|our)\b/.test(q)) return { text: `I don’t see “${asTyped(question).replace(/\b(over)?due\b/g, '').trim()}” in your tasks.`, source: 'Your tasks', actions };
  }
  const named = MONTHS.find((name) => q.split(' ').includes(name));
  const [days, when] = named ? [0, `due in ${named[0].toUpperCase()}${named.slice(1)}`] : /\b(overdue|past due)\b/.test(q) ? [-1, 'overdue'] : /\b(today|tonight)\b/.test(q) ? [0, 'due today'] : /\btomorrow\b/.test(q) ? [1, 'due by tomorrow'] : /\bweek/.test(q) ? [7, 'due this week'] : [30, 'due in the next month'];
  const due = open.filter(({ info }) => (named ? info.daysLeft < 365 && MONTHS[info.dueDate.getMonth()] === named : info.daysLeft <= days));
  if (due.length === 0) {
    return { text: `Nothing is ${when}. ${open.length ? `The next task is ${open[0].task.name}, due ${formatDate(open[0].info.dueDate)}.` : 'Add tasks and they’ll show here.'}`, source: 'Your tasks', actions };
  }
  return { title: `${plural(due.length, 'task')} ${when}`, text: 'Soonest first:', steps: due.slice(0, 8).map((i) => `${i.task.name}: ${whenDue(i.info)}`), source: 'Your tasks', actions };
}

/** "How much did we spend this year?", "What does upkeep cost me?", "How much should I save for repairs?" */
function costAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const actions = [{ label: 'See costs', href: '/tasks?view=costs' }];
  if (/\b(have (i|we)( \w+)? spent|did (i|we)( \w+)? spend|(i|we)(ve)? spent|total spent)\b/.test(q)) {
    const [thing] = findThings(question, data);
    const events = thing ? data.serviceEvents.filter((e) => (thing.system ? e.systemId === thing.at.id : e.itemId === thing.at.id)) : data.serviceEvents;
    const thisYear = new Date(now).getFullYear();
    const asked = Number(/\b20\d\d\b/.exec(q)?.[0]) || (/\blast year\b/.test(q) ? thisYear - 1 : /\bthis year\b/.test(q) || !thing ? thisYear : 0);
    const years = spentByYear(events).filter((y) => !asked || y.year === String(asked));
    const [total, count] = [years.reduce((sum, y) => sum + y.total, 0), years.reduce((sum, y) => sum + y.count, 0)];
    const on = `${thing ? ` on ${thing.at.name}` : ''}${asked ? ` in ${asked}` : ''}`;
    return { text: count ? `You’ve logged ${formatCurrency(total)}${on}, across ${plural(count, 'job')}.` : `No costs are saved${on}. Add what you paid when you mark a job done.`, source: 'Service history', actions };
  }
  // "What did the furnace tune-up cost?" is a job. "What did the furnace cost?" is the furnace.
  if (/\bhow much (did|was|were)\b|\bwhat (did|was)\b.*\b(cost|pay|price)\b/.test(q)) {
    const job = lastJob(question, data);
    const itsName = findThings(question, data).flatMap(({ at, item }) => wordsOf(item?.car ? `${thingName(data, { itemId: at.id })} truck van suv minivan vehicle` : at.name));
    if (job?.cost && subjectOf(question).some((w) => !itsName.includes(w))) return jobAnswer(job);
  }
  const yearly = Math.round(openTasks(data, now).reduce((sum, i) => sum + annualCost(i.task), 0));
  const upkeep = '(upkeep|maintenance|repairs)';
  if (new RegExp(`\\b(should|need to|do) (i|we)\\b.*\\b(save|budget|set aside|put aside)\\b.*\\b${upkeep}\\b|\\bbudget for (home |house )?${upkeep}\\b|\\b${upkeep} budget\\b`).test(q)) {
    return {
      text: `A common rule is about 1% of your home’s value a year: $4,000 for a $400,000 home. Older homes often need more.${yearly ? ` The costs on your tasks add up to about ${formatCurrency(yearly)} a year.` : ''}`,
      source: 'Homebase guides · a rule of thumb',
      actions: [{ label: 'See what will need replacing', href: '/property/replacements' }, ...actions],
    };
  }
  if (new RegExp(`\\b${upkeep}\\b.*\\b(cost\\w*|spend|price)\\b|\\b(cost\\w*|spend) (of|on|for) (my |our |home |house |the )*${upkeep}\\b|\\byearly costs?\\b|\\bhow much do (i|we) spend\\b`).test(q)) {
    return { text: yearly ? `Based on the costs you’ve entered, recurring upkeep runs about ${formatCurrency(yearly)} a year.` : 'Add costs to your tasks and Homebase will estimate your yearly upkeep.', source: 'Your tasks', actions };
  }
  return null;
}

// ---------- In order ----------

/** Questions about the home itself, narrowest first. */
export function savedAnswer(question: string, data: HomeData, now: number): Answer | null {
  return (
    listAnswer(question, data, now) ??
    contactAnswer(question, data) ??
    notedAnswer(question, data) ??
    paperAnswer(question, data, now) ??
    endingAnswer(question, data, now) ??
    costAnswer(question, data, now) ??
    factAnswer(question, data, now) ??
    homeAnswer(question, data, now) ??
    historyAnswer(question, data) ??
    lifespanAnswer(question, data, now) ??
    monthAnswer(question, data, now) ??
    dueAnswer(question, data, now)
  );
}

/** The last look before giving up: anything saved that has every word asked about, like a paint color in a room’s notes. */
export function searchAnswer(question: string, data: HomeData): Answer | null {
  const q = tidy(question);
  const subject = kept(q);
  if (!subject.length || TROUBLE.test(q) || /\bbuy\b/.test(q) || !/^(what|whats|which|where|wheres|who|whos|when|find|look up|do (i|we) have)\b/.test(q)) return null;
  const hits = searchHome(data, subject.join(' ')).flatMap((group) => group.hits.map((hit) => ({ ...hit, record: group.label === 'Records' })));
  if (!hits.length) {
    if (!/^((where (is|are)|wheres|find|look up) (my|our)|where (did (i|we)|have (i|we)) (put|leave|store|keep|left|stored|kept))\b/.test(q)) return null;
    return {
      text: `I don’t see “${subject.join(' ')}” in what you’ve saved. Add it with the room it’s in, and I can tell you next time.`,
      source: 'Your home',
      actions: [{ label: 'Add it', href: '/property/inventory?new=1' }],
    };
  }
  return {
    text: 'This is what you’ve saved about that:',
    // A record is named, not shown: a code in a note shouldn't sit in a chat on screen.
    steps: hits.slice(0, 4).map((hit) => (hit.record || !hit.sub ? hit.title : `${hit.title}: ${hit.sub}`)),
    source: 'Your home',
    actions: [...new Map(hits.map((hit) => [hit.to, { label: `Open ${hit.title}`, href: hit.to }])).values()].slice(0, 2),
  };
}
