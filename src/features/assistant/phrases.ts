import { AI_ANSWERS, AI_LINE } from '../../cloud/aiAnswers';
import type { HomeData } from '../../data/store';
import type { Task } from '../../data/types';
import { addDays, daysBetween, formatDate, formatEvery, formatInterval, toDateInput } from '../../lib/dates';
import { findBuyRecord } from '../buy/buyList';
import { typicalDays } from '../cars/carJobs';
import { repeatText } from '../cars/miles';
import { noGas, SHUTOFFS, shutoffLocation } from '../safety/safety';
import { commonJob, inferTask } from '../tasks/infer';
import type { GuideAction } from './guides';
import type { Answer } from './provider';

/**
 * Written replies to the things people commonly type: greetings, "how do I…" about Domora, and
 * everyday home questions. Plain pattern matching on this device; nothing is generated or sent.
 * The provider checks for danger before any of these.
 */

export interface Phrase {
  /** Tested on the question after `tidy`: lowercase, no apostrophes or end punctuation. */
  test: RegExp;
  title?: string;
  text: string;
  steps?: string[];
  safety?: string;
  actions?: GuideAction[];
  own?: Answer['own'];
  /** Only about the home or Domora: the same words about a car mean something else. */
  home?: true;
}

export const tidy = (question: string) =>
  question
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9/$%\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const HELLO = '(?:hi|hey|hello|hiya|yo|ok|okay)\\b(?: there\\b)?[\\s,!.]*';
/** "Homie won’t answer" is about Homie, so there it isn't a name to leave out. */
const TO_HOMIE = new RegExp(`^\\s*(?:${HELLO})?homie\\b[\\s,:;!.?-]+(?!(?:is|isn|won|wont|does|doesn|doesnt|did|didn|cant|can[’']t|keeps|gave|said|was|has)\\b)(?=\\S)`, 'i');
const TO_ANYONE = new RegExp(`^\\s*${HELLO}(?=(?!there\\b)\\S+\\s+\\S)`, 'i');
/** "Hey Homie, what’s due?" is "what’s due?", so every look-up sees the question first. */
export const withoutHello = (typed: string) => typed.replace(TO_HOMIE, '').replace(TO_ANYONE, '').replace(/,\s*homie[\s?!.]*$/i, '');

/** Words people often misspell, and how they do. */
const MISSPELLED = new Map(
  (
    [
      ['refrigerator', 'refridgerator refrigirator refrigerater refridgerater refrigerador fridgerator'],
      ['toilet', 'toliet tolet toilette toielt'],
      ['faucet', 'fauset faucit facet fawcet'],
      ['furnace', 'furnance furnice furnas'],
      ['thermostat', 'themostat thermastat thermostate termostat'],
      ['ceiling', 'celing cieling ceeling'],
      ['water', 'watter wter'],
      ['leaky', 'leeky'],
      ['leaking', 'leeking leakin'],
      ['leak', 'leek'],
      ['disposal', 'disposle dispossal disposel'],
      ['conditioner', 'conditoner condishoner'],
      ['detector', 'detecter dectector'],
      ['sink', 'sinck'],
      ['gutter', 'guter'],
      ['gutters', 'guters'],
      ['plumber', 'plummer plumer'],
      ['electrician', 'electrition electrican electritian'],
      ['monoxide', 'monixide monoxcide monoxid'],
      ['poison', 'poisen posion'],
      ['swallowed', 'swollowed swalowed'],
      ['gas', 'gass'],
      ['warranty', 'warrenty waranty warrantee'],
      ['receipt', 'reciept reciet receit'],
      ['vacuum', 'vaccum vacume'],
      ['breaker', 'braker'],
      ['tripped', 'triped'],
      ['kitchen', 'kichen kitchin'],
      ['basement', 'basment'],
      ['garage', 'garrage'],
      ['appliance', 'aplliance aplience'],
      ['maintenance', 'maintenence maintainance maintnance'],
      ['calendar', 'calender calandar'],
      ['dishwasher', 'dishwaser diswasher'],
      ['doorbell', 'dorbell'],
      ['smoke', 'smok'],
      ['remind', 'remined remaind'],
      ['tire', 'tyre'],
      ['tires', 'tyres'],
      ['windshield', 'windsheild winshield windscreen'],
      ['wipers', 'wippers'],
      ['exhaust', 'exaust exhuast'],
      ['transmission', 'transmision'],
      ['mileage', 'milage'],
      ['gauge', 'guage'],
    ] as const
  ).flatMap(([right, wrong]) => wrong.split(' ').map((w) => [w, right] as const)),
);

/** Fixes common misspellings and mix-ups before anything is matched, danger included. */
export const spell = (question: string) =>
  question
    .replace(/\ba\.c\.?(?=\W|$)/gi, 'AC')
    .replace(/\bcarbon dioxide\b/gi, 'carbon monoxide')
    .replace(/\bhotwater\b/gi, 'hot water')
    // "My breaks squeal", but not "the pipe breaks".
    .replace(/\bbreak(s?)\b(?= ((are|is|keep|start|started|make|making) (a )?)?(squeal|squeak|grind|pad|pedal|fluid|rotor|fail|light))/gi, 'brake$1')
    .replace(/[a-z]+/gi, (word) => MISSPELLED.get(word.toLowerCase()) ?? word);

export const link = (label: string, href: string): GuideAction => ({ label, href });
export const reminder = (label: string, name: string, every: number): GuideAction => ({ label, task: { name, kind: 'maintenance', every } });
export const repair = (label: string, name: string): GuideAction => ({ label, task: { name, kind: 'repair' } });
export const project = (label: string, name: string): GuideAction => ({ label, task: { name, kind: 'project' } });

/** A car job keeps its miles: the form works out the days from how much the car is driven. */
export const jobReminder = (name: string, { byMiles, intervalDays }: Pick<Task, 'byMiles' | 'intervalDays'>): GuideAction => ({
  label: 'Add a reminder',
  task: { name, kind: 'maintenance', every: byMiles ? byMiles.orDays : intervalDays, miles: byMiles?.every },
});

export const CALL_911: GuideAction = { label: 'Call 911', tel: '911' };
const POISON_HELP: GuideAction = { label: 'Call Poison Help', tel: '1-800-222-1222' };

const CAPABILITIES = [
  'Steps for leaks, no heat, power cuts, broken appliances and everyday repairs',
  'Car trouble, warning lights, and the upkeep people forget',
  'What’s due today, this week or this month',
  'Your plumber’s number, a model number or a warranty you’ve saved',
  'When a job was last done, or how often to do it',
  'Add a job: “remind me to clean the gutters”',
  'How to do something in Domora',
];

/** Whole messages only, so "hi, the sink is leaking" still gets the leak guide. */
const CHAT: Phrase[] = [
  { test: /^(hi|hey|hello|hiya|howdy|yo|good (morning|afternoon|evening))( there| domora| homebase| homie| again)*$|^homie$/, text: 'Hello. Tell me what’s going on at home, or ask what’s due.', actions: [link('See what’s due', '/tasks')] },
  { test: /^(how are you|hows it going|how is it going|whats up|sup)( today)?$/, text: 'Ready when you are. What’s going on at home?' },
  { test: /^(ok |okay |great |perfect |awesome )?(thanks|thank you|thx|ty|cheers|much appreciated)( so much| a lot| very much| domora| homebase| homie)?$/, text: 'You’re welcome. If you fixed something, log it so you’ll know when it was last done.', actions: [link('Log something done', '/records/service-history?log=1')] },
  { test: /^(ok|okay|k|got it|cool|great|nice|perfect|awesome|sounds good|good|understood|makes sense|yes|yeah|yep|yup|sure|no|nope|nah|no thanks)$/, text: 'Okay. Ask another question any time.' },
  { test: /^(bye|goodbye|see you|see ya|later|good night|goodnight)$/, text: 'Bye. Domora keeps track of what’s due while you’re away.' },
  { test: /^(sorry|my bad|never ?mind|forget it|cancel|stop)$/, text: 'No problem. Ask whenever you’re ready.' },
  { test: /^(it|that|this) (worked|works|is fixed|did it|fixed it|helped)( now)?$|^(its|all) (fixed|working|good)( now)?$|^i fixed it$/, text: 'Good. Log it so your home’s history shows what was done and when.', actions: [link('Log it', '/records/service-history?log=1')] },
  { test: /^who (do|should|can) (i|we) call$/, text: 'That depends on what’s wrong. Say it in a few words, like “no heat” or “water under the sink”. If anyone could be in danger, call 911.', actions: [link('Contractors I’ve saved', '/records?show=contractors'), CALL_911] },
  { test: /^(it|that|this) (didnt|did not|doesnt|does not|isnt) (work|help|working|helping)$|^(still|its still) (broken|not working|leaking)$|^not working$/, text: 'Then it’s probably time for a professional. Add a repair task so it isn’t forgotten, and write down what you’ve already tried.', actions: [repair('Add a repair task', ''), link('Find a contractor I saved', '/records?show=contractors')] },
  { test: /^(please )?(help|help me|i need help|can you help( me)?|sos|(its |this is )?an? emergency|emergency|(call )?911|call (the )?(police|fire department|firefighters|ambulance|an ambulance))( please)?$/, title: 'What’s happening?', own: 'danger', text: 'If anyone could be in danger, leave the home and call 911. Otherwise say what’s wrong in a few words, like “water under the sink” or “no hot water”.', actions: [CALL_911, link('Shutoffs and safety', '/property/safety')] },
  { test: /^(what (do|should|can) (i|we) do( now| next| first)?|what now|now what)$/, title: 'What’s happening?', text: 'If anyone could be in danger, leave the home and call 911. Otherwise say what’s wrong in a few words, like “water under the sink” or “no hot water”.', actions: [CALL_911, link('Shutoffs and safety', '/property/safety')] },
  { test: /\bpoison (control|help|center|hotline)\b/, title: 'Poison Help', own: 'danger', text: 'Call 1-800-222-1222. It’s free, day or night. If someone has collapsed, is having a seizure or can’t breathe, call 911 instead.', actions: [POISON_HELP, CALL_911] },
  { test: /^(what can (you|i) (do|ask)( you)?( here)?|what do you do|(what|whats) (is |does |can )?(domora|homebase)( do)?( for)?|what (are you|is this)( for)?|how do(es)? (you|this|it) work|what can you help( me)? with|options|menu|commands)$/, title: 'What I can help with', text: 'Ask in your own words. For example:', steps: CAPABILITIES },
  { test: /^(who are you|who is homie|whats your name|are you (an? )?(ai|bot|robot|chatbot|human|person|real( person)?|chatgpt|claude|siri|alexa)|is this (an? )?(ai|bot|chatgpt))$/, text: AI_ANSWERS ? `I’m Homie, your Domora helper. I look up written guides and what you’ve saved, on this device. ${AI_LINE}` : 'I’m Homie. I’m not an AI and not a person: I look up written guides and what you’ve saved, all on this device. Your questions aren’t sent anywhere.' },
  { test: /^(tell me a joke|make me laugh|say something funny)$/, text: 'Why did the homeowner bring a ladder to the hardware store? The prices were through the roof.' },
  { test: /^(i (dont|do not) know( what to (do|ask))?|not sure|where do i (start|begin)|how do i (start|begin|get started)|im new( here)?|get started)$/, title: 'A good place to start', text: 'These three are worth the most in an emergency or a repair:', steps: ['Save where your main water shutoff is.', 'Add the jobs that are easy to forget, like filters and smoke alarms.', 'Photograph one warranty or receipt you’d hate to lose.'], actions: [link('Start the Health Check', '/property/health')] },
  { test: /^(this (app )?(sucks|is (bad|useless|terrible|stupid))|youre (useless|stupid|no help)|you suck|useless)$/, text: 'Sorry that didn’t help. Try naming the thing and what it’s doing, like “dryer won’t start” or “toilet keeps running”.' },
  {
    test: /^(can|could|should) i (fix|repair|do) (it|this|that|these|them)( myself| on my own)?$/,
    title: 'Do it yourself, or call someone?',
    text: 'Most small repairs are fine to try with the power or water off.',
    steps: ['Call a professional for gas, the electrical panel or new wiring, refrigerant, work on the roof, and walls that hold the house up.', 'Check the warranty first. Opening something up can end it.', 'Stop if it gets worse, or if you can’t shut off the water or power.'],
    actions: [link('Contractors I’ve saved', '/records?show=contractors')],
  },
  { test: /^(the |my |our |a |some )?(water|electric(ity|al)?|lights?|doors?|walls?|floors?|yard|basement|attic|kitchen|bathroom|bedroom|house|home|plumbing|repairs?|something( is)? (broke|broken|wrong))( problems?| issues?| trouble)?$/, title: 'What’s it doing?', text: 'Say what’s wrong in a few words, like “water under the sink” or “lights flicker in the kitchen”, and I’ll find the right steps.' },
  { test: /^(whats the |hows the |how is the |what is the )?(weather|time|date|news|score)\b.{0,20}$|^(write|sing|tell|read) (me )?(a |an )?(poem|story|song|essay|joke about)\b|^play \b/, text: 'I can only help with your home. Ask about a repair, what’s due, or something you’ve saved.' },
];

const HOW = '(how (do|can|would|should) (i|you|we)|how to|where (do|can) (i|we)|can (i|you)|i want to|id like to|help me|show me how to|is there a way to)';
/** "How do I add a room?" and plain "add a room". */
const how = (rest: string) => new RegExp(`(^|\\b)${HOW} .*\\b(${rest})|^(please )?(?=(add|save|scan|upload|create|delete|mark|snooze|reschedule) )(${rest})`);

/** Using Domora itself. */
const APP_HELP: Phrase[] = [
  { test: new RegExp(`${how('(add|create|make|set up|schedule|set) .*(task|job|reminder|chore|to ?dos?\\b)').source}|^(please )?(add|create|make|new|set( up)?) (a |an |another )?(new )?(task|job|reminder|chore|to ?do)( (to|on) (my|the) (list|tasks))?$`), title: 'Add a job', text: 'Tap +, then choose Task or repair for a one-off, or Maintenance reminder for something that repeats.', actions: [link('Add a reminder', '/tasks?new=1&kind=maintenance'), link('Add a one-off task', '/tasks?new=1&kind=repair')] },
  { test: how('(mark|tick|check|cross) .*(done|complete)|(tick|check|cross) (.*(task|job|it) )?off|(complete|finish) .*(task|job)'), text: 'Tap the circle beside the job, or swipe it left. Repeating jobs start counting down again from that day. To add a date, cost or note, open the job and tap Mark done.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(snooze|postpone|delay|reschedule|push back|skip) .*(task|job|reminder|date|\\bit\\b|\\bthis\\b)|move .*(task|job|reminder|due date)'), text: 'Open the job, then tap Snooze a week or Reschedule.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(delete|remove|edit|change|rename) .*(task|job|reminder)'), text: 'Open the job from Tasks, then tap Edit at the top. Changes to a repeating job apply from its next due date.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(add|save|scan|upload|store|keep|attach|photograph) .*(receipt|invoice)'), text: 'Tap +, then Receipt. Attach a photo and save. The details can wait.', actions: [link('Add a receipt', '/records?new=receipt')] },
  { test: how('(add|save|scan|upload|store|keep|attach|register) .*(warranty|warranties)'), text: 'Add its end date and Domora reminds you 60 days before it runs out.', actions: [link('Add a warranty', '/records?new=warranty')] },
  { test: how('(add|save|scan|upload|store|keep|attach) (?!(money )?on )(\\w+ ){0,3}(manual|document|paperwork|file|photo|record|permit|insurance|policy)'), text: 'Tap +, then Record, and choose what kind it is. You can attach photos and PDFs.', actions: [link('Add a record', '/records?new=manual')] },
  { test: how('(add|save|store|keep) .*(contractor|plumber|electrician|handyman|phone number|contact)'), text: 'Save their name, trade and phone number once, and guides will show them when something breaks.', actions: [link('Save a contractor', '/records?new=contractor')] },
  { test: how('(add|save|store|keep|write) .*(note|code|password|wi ?fi)'), text: 'Tap +, then Household note.', actions: [link('Add a note', '/records?new=note')] },
  { test: how('(add|save|register|enter) ((a|an|my|our|the|another|new) )+(\\w+ )?(car|truck|van|suv|minivan|vehicle)$'), text: 'Open Property, then Cars, and tap Add a car. With its mileage, Domora works out when each job is due.', actions: [link('Add my car', '/property/cars?new=1')] },
  { test: how('(add|create) .*\\brooms?\\b'), text: 'Open Property and tap Add a room. Jobs and belongings can then be filed under it.', actions: [link('Open Property', '/property')] },
  { test: how('(add|save) ((a|an|my|our|the|another|new) )+(\\w+ )?(appliance|item|furniture|belonging|electronics|tool|fridge|dishwasher|washer|dryer|oven|tv)s?( (to|in) .*)?$'), text: 'Add it to Home Inventory with its brand and model, so warranties and repairs can link to it.', actions: [link('Add an item', '/property/inventory?new=1')] },
  { test: how('(add|save) ((a|an|my|our|the|another|new) )+(\\w+ )?(system|furnace|water heater|boiler|roof|air conditioner|heat pump|hvac)s?( (to|in) .*)?$'), text: 'Add it in Home Systems with the install year, and Domora tells you when it’s getting old.', actions: [link('Open Home Systems', '/property/systems')] },
  { home: true, test: new RegExp(`${how('(add|save|copy|scan|identify) .*\\bkeys?\\b').source}|^(which|what) key\\b(?!s)|\\bwhat (does|is) this key\\b`), text: 'Save each key with a photo and what it opens. Scan a key helps you work out which one you’re holding.', actions: [link('Open Keys and Locks', '/property/keys'), link('Scan a key', '/property/identify-key')] },
  { test: how('(add|invite|share) .*\\b(person|someone|people|family|member|wife|husband|partner|roommate|spouse|user)'), text: 'In Settings, under Household, tap Add someone. This names people in your home; it doesn’t give them their own access.', actions: [link('Open Settings', '/settings')] },
  { home: true, test: /\b(back ?up|export)\b.*\b(data|home|domora|homebase|everything|file|app|records|tasks)\b|^(back ?up|export|save a backup)$|how .*\bback ?up\b(?!.*(drain|toilet|sink|sewer))/, text: 'In Settings, tap Save a backup. It makes one file with everything, including photos. Keep it somewhere other than this device.', actions: [link('Open backups', '/settings#data')] },
  { home: true, test: /\b(restore|import)\b.*\b(backup|data|home|file)\b|(new|another|different|second|other) (phone|device|computer|laptop|tablet)|\b(sync|move|transfer)\b.*\b(phone|device|computer|laptop|tablet|devices)\b/, text: 'Save a backup file on the old device, then restore it on the new one from Settings. If your copy of Domora offers sign-in, it’s at the top of Settings and does this for you.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(delete|remove|close|cancel) (my |the |this )?account\b/, text: 'In Settings, open your account and tap Delete my account and cloud copy. Your home on this device isn’t touched.', actions: [link('Open Settings', '/settings')] },
  { test: /^(can|does|will|is) (i (use|open|get|run|install) )?(it|this|domora|homebase|the app|this app|my home)\b.*\bon\b.*\b(ipad|iphone|android|tablet|computer|laptop|mac|pc|phone)s?\b/, text: 'Yes. Domora runs in any up-to-date browser. Each device keeps its own copy, so sign in on both, or move a backup file, to see the same home.', actions: [link('Open Settings', '/settings')] },
  { test: how('(add|change|edit|set|enter|update) .*\\b(address|square (feet|footage)|home details)\\b'), text: 'Open Property, then Home details.', actions: [link('Open home details', '/property/details')] },
  { test: /\b(sign|log) ?(in|out|up)\b|\b(my|an|create|delete) account\b/, text: 'You don’t need an account. If sign-in is available, it’s at the top of Settings and keeps a copy of your home in your account.', actions: [link('Open Settings', '/settings')] },
  { test: /dark (mode|theme)|light (mode|theme)|(change|switch) .*(theme|appearance)/, text: 'Choose light, dark or match your device in Settings, under Appearance.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(notifications?|notify|alert me|reminders)\b|\bremind me( when\b.*)?$|\b(can|will|do|does) (you|it|domora|homebase|this app) remind\b/, title: 'Reminders', text: 'Domora can only notify you while it’s open. For reminders that always arrive, add your jobs to your phone’s calendar.', actions: [link('Add jobs to my calendar', '/settings/calendar'), link('Reminder settings', '/settings#reminders')] },
  { test: /\bcalendar\b/, text: 'Tasks has a month calendar with every job on its day. You can also put your jobs in your phone’s calendar.', actions: [link('Open the calendar', '/tasks?view=calendar'), link('Use my phone’s calendar', '/settings/calendar')] },
  { test: /home ?screen|(install|download) (the |this )?(app|domora|homebase)|app store/, text: 'Domora installs from your browser. Settings has the steps for your device, under App.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(works?|use|used|run|open|available)\b.*\b(offline|without (the )?(internet|wi ?fi|signal|a connection))\b|^offline( mode)?$/, text: 'Yes. Once Domora has loaded, your home and these guides work without a connection.' },
  { test: /\b(my data|who can see|privacy( policy)?$|privacy (of|for|settings))|\b(is|are|how) .*\b(this app|the app|domora|homebase|data)\b.*\b(private|secure|safe)\b|(is|how) (private|secure) is (this|it)|is (this|it) (private|secure)\b/, text: 'Your home is saved on this device. If you sign in, a copy is also kept in your account. Questions you type here aren’t saved.' + (AI_ANSWERS ? ` ${AI_LINE}` : ' They aren’t sent anywhere either.'), actions: [link('Privacy policy', '/legal/privacy'), link('Your data', '/settings#data')] },
  { test: /(erase|delete|clear|wipe|reset) (everything( (in|on|from) (domora|homebase|(the|this) app|(this|my) (device|phone)))?$|(all )?(of )?(my|the) (data|tasks|records)\b|the app\b|(domora|homebase)\b)/, text: 'Settings has Erase everything on this device. It can’t be undone, so save a backup first.', actions: [link('Your data', '/settings#data')] },
  { test: /\b(house|home|pet|cat|dog) ?sitter\b|\b(house|home) ?sitting\b/, text: 'The house-sitter sheet puts your shutoffs, who to call and your instructions on one page to print or send.', actions: [link('Open the sheet', '/property/sitter')] },
  { test: /insurance inventory|(list|inventory) (of|for) .*(belongings|insurance)/, text: 'The insurance inventory lists your belongings by room, with the serial numbers, values and photos you’ve saved.', actions: [link('Open the inventory', '/property/belongings')] },
  {
    test: /\bwarrant\w*\b.*\b(claims?|cover)\b|\bclaim\b.*\bwarrant/,
    title: 'Make a warranty claim',
    text: 'Open the warranty and tap Make a claim. Domora writes the message from what you’ve saved, and you send it.',
    steps: ['Read what it covers first. Most warranties cover faults, not wear, accidents or water damage.', 'Have the model number, serial number and receipt ready.', 'Don’t pay for a repair before you’ve asked. It can end the warranty.'],
    actions: [link('Open my warranties', '/records?show=warranties')],
  },
  { test: /^(open|go to|show( me)?|where (is|are)|wheres)( the| my)? settings$/, text: 'Settings has your appearance, reminders, backups and household.', actions: [link('Open Settings', '/settings')] },
  { test: how('(search|look up|find (something|anything|things))( |$)'), text: 'Search covers your jobs, records, systems, belongings and rooms in one place.', actions: [link('Open search', '/search')] },
  { test: /(save|budget|put aside|set aside|plan) .*(replac|new (roof|furnace|water heater))/, text: 'The replacement planner shows what’s likely to wear out next, and what to put aside each month from the costs you enter.', actions: [link('Open the planner', '/property/replacements')] },
  { test: /\b(home|house|domora|homebase) report\b|\bprint\b|(make|create|get) a report|sell(ing)? (my|the|our) (house|home)/, text: 'The home report gathers your systems, records and service history in one document you can print or hand to a buyer.', actions: [link('Open the home report', '/property/report')] },
  // Home questions that would otherwise read as a lookup ("next month", "find a plumber").
  { test: /vacation|\bon (a |the |our |my )?holiday\b|\b(i|im|we|were|ill|well) (am |are |will |be |going )*away\b|\bgoing away (for|on|next|this|over)\b|leaving (the )?(house|home) for/, title: 'Before you go away', text: 'Ten minutes that can prevent a flood.', steps: ['Close the main water shutoff, unless a fire sprinkler system or heating boiler needs it.', 'In winter, leave the heat at 55°F or higher.', 'Unplug what doesn’t need to stay on.', 'Lock up, pause deliveries and tell someone you trust.'], actions: [link('Where is my shutoff?', '/property/safety'), link('Sheet for a house sitter', '/property/sitter')] },
  { test: /(find|hire|choose|pick|vet) (me )?(a|an|some|good)\b.*(contractor|plumber|electrician|roofer|handyman|someone|pro\b|professional)|(contractor|plumber|electrician).*(scam|trust|rip)|\b(get|getting|compare|comparing|need|want|ask for) (\w+ ){0,2}(quotes?|bids?)\b|\b(know|recommend|suggest)\b.*\b(contractor|plumber|electrician|roofer|handyman)s?\b/, title: 'Hire someone good', text: 'A little checking up front saves a lot later.', steps: ['Ask neighbors for names, then get three written quotes.', 'Check their license and insurance with your state or city.', 'Agree the scope, price and dates in writing.', 'Keep the deposit small and don’t pay in full until the work is finished.'], actions: [link('Contractors I’ve saved', '/records?show=contractors'), link('Save a contractor', '/records?new=contractor')] },
];

const FIXTURE = '(toilet|sink|faucet|washer|washing machine|dishwasher|ice ?maker|fridge|refrigerator|shower|tub)';

/** Everyday home questions the longer problem guides don't cover. The first match answers, so a narrower problem comes before a broader one. */
const HOME_HELP: Phrase[] = [
  { test: /toilet (seat|lid)/, title: 'Toilet seat', text: 'Two bolts hold it on, and most seats take ten minutes to swap.', steps: ['Loose: flip up the caps at the back, hold the nut underneath and tighten each bolt.', 'Replacing it: undo both bolts and lift the seat off.', 'Measure from the bolt holes to the front of the bowl first. About 16½ inches is round, and 18½ is elongated.', 'Tighten the new bolts by hand, then a little more. Too tight can crack the porcelain.'] },
  { test: /toilet.*\b(loose|rock(s|ing)?|wobbl\w*|base)\b|\b(loose|wobbly|rocking) toilet\b|\b(water|pools?|puddles?)\b.*\b(around|under|behind|beside|near|by|next to) (the |my )?(\w+ )?toilet/, title: 'Loose toilet, or water at its base', text: 'Dry the floor first, then see where the water comes back.', steps: ['From the tank or its hose: close the valve behind the toilet, then tighten or replace that part.', 'If the toilet rocks, tighten the two bolts at its base a quarter turn at a time, one side then the other.', 'If water comes out at the base when you flush, the wax seal has failed. The toilet has to be lifted to replace it, which is a plumber’s job unless you’ve done it before.', 'Use another bathroom until it’s fixed. That water is waste water.'], safety: 'A soft or spongy floor around the toilet means water has got into it. Have it checked.', actions: [repair('Add a repair task', 'Fix the loose toilet')] },
  { test: /\b(leak\w*|drip\w*)\b.*\b(faucet|tap|shower ?head|spigot)\b|\b(faucet|tap|shower ?head|spigot)\b.*\b(leak\w*|drip\w*|wont (turn|shut) off)\b|\bshower wont (turn|shut) off\b/, title: 'Dripping faucet', text: 'A worn washer or cartridge is almost always the cause, and the part is cheap.', steps: ['Close the small valves under the sink, or the main shutoff for a shower or outdoor tap. Then open the tap to empty it.', 'Cover the drain so a screw can’t fall in.', 'Two handles: replace the rubber washer and O-ring in the side that drips. One handle: replace the cartridge.', 'Take the old part to the store to match it.', 'Shower head: unscrew it, wrap the threads in plumber’s tape and tighten it by hand.'], safety: 'If a valve won’t close, don’t force it. Use the main water shutoff.', actions: [repair('Add a repair task', 'Fix the dripping faucet'), link('Where is my shutoff?', '/property/safety')] },
  { test: /\b(replace|change|remove|install|swap|take (off|out)|fix|tighten)\b.*\bfaucet\b|\bfaucet\b.*\b(loose|handle|wobbl\w*|stiff)\b|\bloose faucet\b/, title: 'Replace a faucet', text: 'A loose handle usually only needs the screw under its cap tightened. To swap the whole faucet:', steps: ['Count the holes in your sink and how far apart they are, and buy a faucet that fits.', 'Close both valves under the sink and open the faucet to empty it.', 'Photograph the connections, then undo the supply lines with a bucket underneath.', 'Undo the nuts that hold it from below. A basin wrench reaches them.', 'Fit the new faucet and supply lines, open the valves slowly and check for drips.'], actions: [repair('Add it as a task', 'Replace the faucet')] },
  { test: /\b(valve|shut ?off)\b.*\b(stuck|seized|jammed|frozen|hard to turn|wont (turn|close|move|open|shut))\b|\b(stuck|seized)\b.*\b(valve|shut ?off)\b|\b(cant|wont) (turn|shut)\b.*\bwater\b.*\boff\b|\bwater wont (turn|shut) off\b/, title: 'A shutoff valve that won’t turn', text: 'Don’t force it. An old valve can snap and start a leak.', steps: ['Loosen the nut just behind the handle a quarter turn, work the handle gently back and forth, then tighten the nut again.', 'A small valve under a sink or toilet: close the main shutoff and use that instead.', 'The main one: your water company can close the valve at the street. Call them if water is running.', 'Have a plumber replace it, so it works when you need it.'], actions: [repair('Add a repair task', 'Replace the stuck shutoff valve'), link('Shutoffs and safety', '/property/safety')] },
  { test: new RegExp(`^(?!.*\\b(leak\\w*|drip\\w*|wont|doesnt|keeps)\\b).*(\\b(turn|shut|cut)(ing)?\\b.*\\boff\\b.*\\b${FIXTURE}\\b|\\b(turn|shut|cut)(ing)?\\b.*\\b${FIXTURE}\\b.*\\boff\\b|\\b(shut ?off|valve)s?\\b.*\\b${FIXTURE}\\b|\\b${FIXTURE}\\b.*\\b(shut ?off|valve)s?\\b)`), title: 'Turn off the water to one fixture', text: 'Turn its valve clockwise until it stops.', steps: ['Sink or toilet: a small valve on the pipe under or behind it.', 'Dishwasher: usually under the kitchen sink.', 'Washer: the two taps on the wall behind it.', 'Fridge or ice maker: behind it, under the sink, or in the basement below.', 'Shower or tub: most have no valve of their own, so use the main shutoff.'], safety: 'Don’t force a stuck valve. Use the main water shutoff instead.', actions: [link('Where is my shutoff?', '/property/safety')] },
  { test: /^(?!.*\b(wont|keeps|itself|leak\w*)\b).*(\b(turn|shut|cut)\w*\b.*\bgas\b.*\b(stove|oven|range|dryer|fireplace|grill|water heater|furnace)\b|\b(turn|shut)\w* off (the |my |our )?gas (stove|oven|range|dryer|fireplace|grill|water heater|furnace)\b)/, title: 'Turn off the gas to one appliance', text: 'Its own valve is on the gas pipe behind or beside it.', steps: ['Turn the appliance off first.', 'Give the valve a quarter turn, so the handle sits across the pipe.', 'When you turn it back on, relight any pilot the way the label says.'], safety: 'If you smell gas, don’t go looking for the valve. Leave, and call from outside.' },
  { test: /\b(turn|shut|close|drain)\w*\b.*\b(outside|outdoor|garden|sprinklers?|irrigation|spigots?|hose)\b/, title: 'Turn off the outside water', text: 'Do this before the first freeze.', steps: ['Disconnect the garden hose. Water trapped in it can split the pipe.', 'Find the valve on the pipe that goes out through the wall, often in the basement, crawl space or garage, and close it.', 'Open the outdoor tap and leave it open so the rest drains out.', 'Sprinklers: turn the controller off and close the system’s own valve. Where it freezes hard, have the lines blown out.'], actions: [reminder('Remind me every year', 'Shut off and drain the outside water', 365)] },
  { test: /\bgas\b.*\bback on\b|\bback on\b.*\bgas\b|\bturn on (the |my )?gas$/, title: 'Let the gas company turn it back on', text: 'Once gas has been shut off at the meter, only the gas company should turn it on again. They check for leaks and relight the pilots.', steps: ['Call the number on your gas bill and ask for a relight.', 'Someone usually has to be home for it.', 'Leave the valve alone until then, even if you closed it yourself.'], safety: 'If you smell gas, leave now and call from outside.' },
  { test: /\bwater\b.*\bback on\b|\bback on\b.*\bwater\b|\bturn on (the |my )?water$|\bturn (the |my )?water on\b/, title: 'Turn the water back on', text: 'Slowly is the trick. A rush of water can shake a joint loose.', steps: ['Open one cold tap a little and close the rest.', 'Open the main shutoff slowly: a round handle turns counterclockwise, and a lever ends up in line with the pipe.', 'Let the tap spit until it runs steady. That’s only air.', 'Run the other taps one at a time, then look for drips under sinks and at the water heater.'], safety: 'If the water heater was drained, keep it off until the hot tap runs steady.' },
  { test: /^(?!.*\b(wont|cant|keeps|back on)\b).*\b(turn|shut|switch|cut)(ing)?\b.*\b(power|electricity|breaker|circuit)\b.*\b(to|for|in) \w+/, title: 'Turn off the power to one room or appliance', text: 'You’re looking for its breaker, and a lamp will tell you when you’ve found it.', steps: ['Turn on a light or plug in a lamp in that room, or switch the appliance on.', 'At the panel, switch breakers off one at a time until it goes out.', 'Check every wire and outlet you’ll touch with a voltage tester. One room can be on two circuits.', 'Write what it does next to the breaker.'], safety: 'Don’t touch the panel if it’s wet, hot, buzzing or smells burnt.', actions: [link('Where is my panel?', '/property/safety')] },
  { test: /^(?!.*\b(toilet|fridge|refrigerator|ice ?maker|washer|washing|dishwasher|basement)\b).*(\bno (running )?water\b(?! (pressure|heater|softener|filter|damage))|\b(the|our|my) water (is|was|got|went|has been) (out|off|shut off|turned off)\b|\bwater (isnt|wont|doesnt|stopped|is not) (work|run|com|flow)\w*)/, title: 'No water', text: 'First find out whether it’s only your home.', steps: ['Try a tap on each floor. If only one is dry, check the small valve under it.', 'Check the main water shutoff is fully open.', 'Ask a neighbor, or check your water company’s website. If the whole street is off, it’s theirs to fix.', 'In freezing weather a pipe may be frozen. Open the tap and warm the pipe with a hair dryer, never a flame.', 'On a well, check the pump’s breaker.'], safety: 'If a pipe has split, close the main shutoff and call a plumber.', actions: [repair('Add a repair task', 'Find out why there’s no water'), link('Where is my shutoff?', '/property/safety')] },
  { test: /^(?!.*\b(dishwasher|washer|washing|toilet|pool)\b).*(\b(brown|yellow|orange|rusty|black|cloudy|milky|discolou?red|dirty) (\w+ )?water\b|\bwater\b(?! (stain|spot|damage|heater|bill)).*\b(brown|yellow|orange|rusty|black|cloudy|milky|discolou?red|smells?|smelly|stinks?|tastes?)\b)/, title: 'Brown, cloudy or odd-tasting water', text: 'Don’t drink it until you know why.', steps: ['Run a cold tap for a few minutes. Rust stirred up in the street pipes usually clears, though it can take a few hours.', 'Ask a neighbor or call your water company. They’ll know about nearby work, and can test it.', 'Only from the hot tap: the water heater probably needs flushing.', 'Cloudy water that clears in the glass is only tiny air bubbles.', 'Don’t run hot water or wash clothes until it’s clear.'], safety: 'If there’s a boil-water notice, follow it. If you’re on a well, have the water tested.', actions: [repair('Add a repair task', 'Find out why the water is discolored')] },
  { test: /\bwater hammer\b|\b(bang\w*|knock\w*|thump\w*|clunk\w*|rattl\w*|hammering|noisy)\b.*\bpipes?\b|\bpipes?\b.*\b(bang\w*|knock\w*|thump\w*|clunk\w*|rattl\w*|nois\w*)\b/, title: 'Banging pipes', text: 'A bang when a tap or the washer shuts off is called water hammer.', steps: ['Fit a water hammer arrestor on that line. Behind a washer it just screws on.', 'Strap down any loose pipe you can reach.', 'Close the main shutoff, open the highest and lowest taps until they run dry, close them, then turn the water back on slowly. That puts back the air that cushions the pipes.', 'If it happens all over the house, ask a plumber to check the water pressure. It should be under 80 psi.'], actions: [repair('Add a repair task', 'Quiet the banging pipes')] },
  { test: /\bwater bill\b|\bhidden leak\b|\b(save|conserve|use less) water\b|\bwater usage\b/, title: 'High water bill', text: 'A hidden leak is the usual cause, and the toilet is the first place to look.', steps: ['Put a few drops of food coloring in the toilet tank and wait 10 minutes. If color reaches the bowl, replace the flapper.', 'Read the water meter, use no water for two hours, then read it again. If it moved, something is leaking.', 'Check faucets, outdoor taps and sprinklers for drips.', 'Can’t find it? Call a plumber. Some water companies lower the bill once a leak is fixed.'], actions: [repair('Add a repair task', 'Find the hidden water leak')] },
  { test: /\bsump\b/, title: 'Sump pump trouble', text: 'Check it before the next heavy rain.', steps: ['Check it’s plugged in, and press Reset on its GFCI outlet.', 'Lift the float. If the pump starts, the float was caught on something.', 'Test it: pour a bucket of water into the pit. It should start, empty the pit and switch off.', 'Runs all the time, or never empties the pit: look for a stuck float, or a clog or ice in the pipe outside.', 'Plan to replace it at about 10 years. A battery backup keeps it going in a power cut.'], safety: 'Don’t step into standing water to reach it. If water is rising and the pump is dead, call a plumber.', actions: [reminder('Remind me every 3 months', 'Test the sump pump', 90)] },
  { test: /\b(basement|crawl ?space|cellar)\b.*\b(water(?! (heater|softener|tank|meter|filter|shut|main|line))|wet|seep\w*|leak\w*)\b|\b(water(?! (heater|softener|tank|meter|filter|shut|main|line))|wet|seep\w*)\b.*\b(basement|crawl ?space|cellar)\b/, title: 'Water in the basement', text: 'First rule out a pipe. If the water meter moves with every tap off, close the main shutoff.', steps: ['After rain: clear the gutters, and make sure downspouts empty several feet from the house.', 'Add soil so the ground slopes away from the walls.', 'Check the sump pump runs.', 'Near the water heater, the washer or a pipe: close that valve.', 'Dry it within a day or two with fans and a dehumidifier, before mold starts.'], safety: 'Don’t walk into standing water near outlets, cords or the panel. Ask your power company to cut the power first.', actions: [repair('Add a repair task', 'Fix the water in the basement'), link('Where is my shutoff?', '/property/safety')] },
  { test: /\bice dams?\b|\bicicles?\b|\b(ice|snow)\b.*\b(roof|gutters?)\b|\b(roof|gutters?)\b.*\b(ice|snow)\b/, title: 'Ice or heavy snow on the roof', text: 'Work from the ground, and never climb onto an icy roof.', steps: ['Pull snow off the lower few feet with a long-handled roof rake.', 'To open a channel through an ice dam, fill a nylon stocking with calcium chloride ice melt and lay it across the dam. Rock salt damages shingles and plants.', 'Don’t chip at the ice. That breaks shingles.', 'If water is coming in, catch it, move things out of the way and take photos for insurance.', 'Later, seal air leaks and add insulation in the attic. Heat escaping there is what causes ice dams.'], safety: 'Stay clear of hanging icicles and power lines. If the roof sags or doors start sticking, get out from under it and call a professional.', actions: [repair('Add a repair task', 'Deal with the ice dam'), link('Find my insurance', '/records?show=paperwork')] },
  { test: /\bgutters?\b|\bdownspouts?\b/, title: 'Clean or fix the gutters', text: 'Pick a dry day, and take your time on the ladder.', steps: ['Set a stable ladder on level ground, with someone holding it.', 'Scoop the leaves out by hand, starting near the downspout, then flush with a hose.', 'If the downspout backs up, feed a plumber’s snake in from the bottom.', 'A sagging gutter needs a new hanger screwed into the board behind it.', 'Check that downspouts empty several feet from the house.'], safety: 'Stay off the roof and well away from power lines. For a second floor or a steep slope, hire someone.', actions: [reminder('Remind me twice a year', 'Clean the gutters', 180)] },
  { test: /\b(tree|branch|limb)\b(?! (stand|lights|skirt)).*\b(fell|fallen|down|on|hanging|leaning|dead|crack\w*|touching|over)\b|\b(fallen|dead|leaning|remove|cut down|trim)\b.*\b(?!christmas )\w+ ?(tree|branch(es)?|limb)\b/, title: 'Tree or branch down', text: 'Look for wires first. If any touch the tree, stay at least 35 feet away and call 911.', steps: ['If it hit the house, stay out of that room.', 'Take photos before anything is moved, then call your home insurance.', 'If the roof is open, ask a roofer or tree service for an emergency tarp.', 'You can cut up small branches lying on the ground. Leave anything big, leaning or hanging to a tree service.'], safety: 'Never use a chainsaw from a ladder, or above your shoulders.', actions: [repair('Add a repair task', 'Deal with the fallen tree'), link('Find my insurance', '/records?show=paperwork')] },
  { test: /\b(fence|gate)\b.*\b(broken?|loose|lean\w*|fell|fallen|sag\w*|rot\w*|stuck|wont|fix|repair|post|down|blew)\b|\b(fix|repair|broken|leaning|rotten|sagging)\b.*\b(fence|gate)\b/, title: 'Fix a fence or gate', text: 'It’s usually one bad post or a loose hinge.', steps: ['Leaning post: dig around it, brace it upright and fill the hole with fast-setting concrete.', 'Rotten post: replace it, or bolt a steel repair post beside it.', 'Loose board: use exterior screws, not nails.', 'Sagging gate: tighten the hinges, then add an anti-sag cable from corner to corner.', 'Shared with a neighbor? Agree who pays before you start.'], safety: 'Call 811 a few days before you dig. It’s free, and they mark the buried lines.', actions: [repair('Add a repair task', 'Fix the fence')] },
  { test: /\bsprinkler heads?\b|\bsprinklers?\b.*\b(broken?|stuck|wont|spray\w*|not|leak\w*)\b|\bbroken sprinklers?\b/, title: 'Broken sprinkler head', text: 'Most heads unscrew by hand, and a new one costs a few dollars.', steps: ['Turn the system off at its controller.', 'Dig a small circle around the head, keeping dirt out of the pipe, and unscrew it.', 'Take it to the store and buy the same type and size.', 'Screw the new one on by hand, run that zone and aim the spray.', 'A whole zone that won’t come on is usually its valve or wiring. Call an irrigation company.'], actions: [repair('Add a repair task', 'Replace the sprinkler head')] },
  { test: /\bdeck\b.*\b(rot\w*|loose|soft|sag\w*|wobbl\w*|splinter\w*|stain|seal|reseal|boards?|railing)\b|\b(stain|seal|reseal|refinish|repair|fix|rotten|loose|clean)\b.*\bdeck\b/, title: 'Look after a deck', text: 'Check for rot first. Everything else is cosmetic.', steps: ['Push a screwdriver into the boards, the posts and where the deck meets the house. If it sinks in easily, that wood is rotten.', 'Replace bad boards, and swap popped nails for exterior screws.', 'Clean it, let it dry for two days, then seal or stain it. Every two to three years is typical.'], safety: 'Stay off a deck that sways, sags or is pulling away from the house until it has been inspected.', actions: [reminder('Remind me every 2 years', 'Reseal the deck', 730), repair('Add a repair task', 'Repair the deck')] },
  { test: /\b(driveway|sidewalk|concrete|asphalt|patio|walkway)\b.*\b(crack\w*|holes?|pothole|sunk\w*|sinking|uneven|repair|fix|seal\w*)\b|\b(crack\w*|seal|reseal|fix|repair)\b.*\b(driveway|sidewalk|concrete|asphalt|patio|walkway)\b/, title: 'Cracks in a driveway or path', text: 'Fill them before winter. Water that freezes in a crack makes it wider.', steps: ['Pull out weeds and sweep the crack clean.', 'Concrete: use crack filler for narrow cracks and patching mix for wide ones.', 'Asphalt: use asphalt crack filler, then seal the whole surface every few years.', 'Work on a dry, mild day, as the label says.', 'A slab that has sunk or lifted can trip someone. Ask about raising it before you replace it.'], actions: [repair('Add a repair task', 'Fill the driveway cracks')] },
  { test: /\bfoundation\b|\bstair ?step\w* cracks?\b|\bcrack\w*\b.*\b(basement|brick|block)\b/, title: 'Cracks in the foundation', text: 'Most hairline cracks come from concrete drying. Size, shape and movement tell you which ones matter.', steps: ['Mark each end in pencil with the date, and photograph it next to a coin. Look again in a month or two.', 'A thin crack that stays the same can be sealed to keep water out.', 'Keep the gutters clear and the soil sloping away from the walls.'], safety: 'Call a structural engineer if a crack is wider than ¼ inch, growing, horizontal or stair-stepped, or if a wall bows or doors start sticking.', actions: [repair('Add a repair task', 'Check the foundation crack again')] },
  { test: /^(?!.*\b(leak\w*|drip\w*)\b).*(\bshingles?\b|\b(problem|trouble|issue|something wrong) with (my|the|our) (\w+ )?roof$|\broof\b.*\b(damage\w*|repair|fix|sag\w*|old|new|replace)\b|\b(fix|repair|new|replace)\b.*\broof\b|\bhole in (my|the|our) (\w+ )?roof\b)/, title: 'Missing shingles or roof damage', text: 'Get it looked at before the next rain.', steps: ['Photograph it from the ground, zoomed in.', 'Look for damp in the attic and on the ceiling below it.', 'Get two or three written quotes. A small patch is a quick job for a roofer.', 'Wind and hail damage is often insured, so ask before you pay for repairs.'], safety: 'Stay off the roof.', actions: [repair('Add a repair task', 'Repair the roof'), link('Find my insurance', '/records?show=paperwork')] },
  { test: /\b(clean|wash|streaks?)\b.*\b(windows?|glass|shower doors?|mirrors?)\b|\bsoap scum\b|\blimescale\b|\bhard water (stains?|spots?)\b/, title: 'Clean glass and soap scum', text: 'Equal parts white vinegar and warm water does most of it.', steps: ['Shower door or tile: spray, wait 10 to 15 minutes, scrub with a soft sponge and rinse.', 'Windows: wash with a drop of dish soap in water, then dry with a squeegee or microfiber cloth, out of the sun.', 'Wipe the shower door dry after each use, and it stays clear far longer.', 'Keep vinegar off marble, granite and other stone.'], safety: 'Never mix vinegar with bleach. Together they make a poisonous gas.' },
  { test: /\bcaulk\w*\b|\bre ?caulk\w*\b/, title: 'Re-caulk a tub or sink', text: 'New caulk won’t stick to old, so take your time on the first step.', steps: ['Cut and scrape out all the old caulk.', 'Wipe the gap with rubbing alcohol and let it dry completely.', 'Use 100% silicone, or caulk labeled for kitchens and baths. For a tub, fill it with water first so the gap won’t open up later.', 'Run one steady line, smooth it with a wet finger, and keep it dry for 24 hours or as long as the tube says.'], actions: [repair('Add it as a task', 'Re-caulk the tub')] },
  { test: /^(?!.*ceiling tile).*(\bgrout\w*\b|\bregrout\w*\b|\b(loose|cracked|broken|chipped) (\w+ )?tiles?\b|\btiles?\b.*\b(loose|crack\w*|came off|fell|fallen|chipped|broken)\b)/, title: 'Tile and grout', text: 'Clean first. Grout that looks ruined is often only dirty.', steps: ['Dirty grout: scrub with baking soda and water on a stiff brush, rinse, and seal it once it’s dry.', 'Crumbling grout: scrape it out with a grout saw, press in new grout, and wipe the tiles with a damp sponge.', 'Loose or cracked tile: lift it out, scrape off the old adhesive, stick it or a match down with tile adhesive, and grout around it a day later.', 'Several loose tiles in a shower can mean water has got behind them. Have that checked first.'], safety: 'Old vinyl floor tile and its glue can contain asbestos. Have it tested before you break or sand it.' },
  { test: /\bhow much paint\b|\bhow many (gallons|cans)\b|\bgallon of paint\b/, title: 'How much paint you need', text: 'A gallon covers about 350 to 400 square feet, one coat.', steps: ['Add up the width of every wall and multiply by the height.', 'Take off about 20 square feet for each door and 15 for each window.', 'Double it for two coats, which most color changes need.', 'For example, a 12 by 12 foot room with 8-foot ceilings needs about two gallons for two coats.'] },
  { test: /^(?!(what|which) (paint|color)|.*\bceiling\b.*\b(peel|bubbl|stain)|.*\bbubbl).*(\b(paint|painting|repaint)\b.*\b(rooms?|walls?|bedroom|bathroom|kitchen|ceiling|house|cabinets?|trim|doors?|interior|exterior)\b|\bpaint\b.*\b(peel\w*|chip\w*)\b|\bpeeling paint\b|^how (do i|to) paint$)/, title: 'Paint a room', text: 'Most of a good paint job is the hour before you open the can.', steps: ['Scrape off anything loose, fill holes, sand smooth and wipe off the dust.', 'Tape the edges and cover the floor.', 'Prime bare drywall, stains and dark colors.', 'Brush along the edges first, then roll each wall from the top down.', 'Let it dry as long as the can says, then put on a second coat.'], safety: 'If your home was built before 1978, test for lead before you sand or scrape old paint.', actions: [project('Plan it', 'Paint a room')] },
  { test: /\b(carpet|rug|upholstery|couch|sofa|mattress)\b.*\b(stain\w*|spill\w*|spots?|wine|coffee|pee|urine|blood|wax|smells?)\b|\b(stain\w*|spill\w*|wine|coffee|pee|urine|blood|wax)\b.*\b(carpet|rug|couch|sofa|mattress|upholstery)\b/, title: 'Get a stain out of carpet', text: 'Blot, don’t rub, and try any cleaner on a hidden spot first.', steps: ['Soak up what you can with a clean white cloth, working from the edge in.', 'Dab on a teaspoon of dish soap in a cup of water: warm for most stains, cold for blood.', 'Blot with plain water, then press dry with a towel.', 'Pet accidents: use an enzyme cleaner, or the smell comes back.', 'Wax or gum: harden it with ice and lift it off.'] },
  { test: /^(?!.*\bwithout\b).*(\b(scratch\w*|scuff\w*|gouge\w*)\b.*\b(floors?|hardwood|laminate)\b|\b(floors?|hardwood|laminate)\b.*\b(scratch\w*|scuff\w*|gouge\w*)\b)/, title: 'Scratched wood floor', text: 'Match the fix to how deep it is.', steps: ['Scuffs: rub gently with a damp cloth or a clean tennis ball.', 'Light scratches: fill them with a touch-up marker or wax stick that matches the floor.', 'Deep gouges: press in matching wood filler, let it dry, sand lightly and seal it.', 'Put felt pads under furniture so it doesn’t happen again.'] },
  { test: /\bceiling fan\b|\bfan\b.*\bwobbl\w*|\bwobbl\w*.*\bfan\b/, title: 'Ceiling fan trouble', text: 'Switch it off at the breaker before you touch it.', steps: ['Wobbles: tighten the screws that hold the blades, then the ones where the fan meets the ceiling.', 'Still wobbles: use a blade-balancing kit from a hardware store.', 'Won’t spin: check the pull chain, the wall switch and the small reverse switch on its body.', 'Counterclockwise in summer, clockwise on low in winter.'], safety: 'If the whole fan moves at the ceiling, stop using it. It has to hang from a box rated for a fan, which is a job for an electrician.', actions: [repair('Add a repair task', 'Fix the ceiling fan')] },
  { test: /\b(bathroom|bath|exhaust) fan\b|\bfan\b.*\bbathroom\b/, title: 'Bathroom fan noisy or weak', text: 'It’s usually just dust.', steps: ['Switch it off at the breaker.', 'Pull the cover down, squeeze the two springs to free it, and wash it.', 'Vacuum the dust off the blades and motor.', 'Test it: a running fan should hold a square of toilet paper against the cover.', 'Still noisy or dead: a new motor or fan that fits the same housing is a common fix.'], actions: [repair('Add a repair task', 'Fix the bathroom fan')] },
  { test: /\b(christmas|holiday|xmas|string|fairy) lights\b/, title: 'Holiday lights', text: 'Outside, use only lights marked for outdoors.', steps: ['Half a string is out: look for a loose or broken bulb, then check the small fuse in the plug.', 'Hang them with plastic clips, not nails or staples.', 'Plug outdoor lights into a GFCI outlet, and don’t join more strings than the box says.', 'Use a stable ladder with someone holding it, away from power lines.', 'Turn them off when you go out or to bed.'], safety: 'Throw out any string with frayed wires or cracked sockets.' },
  { test: /\b(change|replace|swap|unscrew|remove|broken|broke|stuck)\b.*\bbulbs?\b|\bbulbs?\b.*\b(broke|broken|stuck|burn(s|ed|t|ing)? out|change|replace|blown?|high)\b|\bwhat (kind|type|size|wattage)\b.*\bbulb/, title: 'Change a light bulb', text: 'Switch the light off and let the bulb cool first.', steps: ['Match the base, and don’t go over the wattage printed on the fixture.', 'High ceiling: use a bulb-changing pole, or a stable ladder with someone holding it.', 'Broken bulb: switch off the breaker, put on gloves and turn the base out with pliers.', 'Bulbs that keep burning out can mean too high a wattage or a loose connection. Have an electrician look.'], safety: 'A broken compact fluorescent holds a little mercury. Open a window and pick up the pieces with stiff paper, not a vacuum.' },
  { test: /^(?!.*\b(all|house|half|power|whole|every|upstairs|downstairs|several|outage|flicker\w*|dim\w*|buzz\w*|pilot|indicator|warning)\b|.*\blights\b.*\b(out|off)\b).*(\b(lights?|lamp|light switch|light fixture)\b.*\b(not work\w*|wont (turn|come|work|go)\w*|doesnt work|stopped work\w*|dead|broken|went out|is out|isnt working|arent working)\b|\bbroken light\b)/, title: 'A light won’t come on', text: 'Rule out the bulb first.', steps: ['Try a bulb you know works.', 'Check the breaker, and press Reset on any GFCI outlet nearby.', 'If other lights or outlets are out too, it’s the circuit, not the light.', 'A switch that’s loose, crackles or does nothing with a good bulb needs replacing.'], safety: 'Before touching any wiring, switch off the breaker and check with a voltage tester. If you’re not sure, call an electrician.', actions: [repair('Add a repair task', 'Fix the light')] },
  { test: /^(?!.*\b(turn(ing)? (off|down)|shut(ting)? off|mute|silence|disable|install|add|replace)\b).*\bdoor ?bell\b/, title: 'Doorbell not working', text: 'It’s usually the battery or the button.', steps: ['Battery model: charge or replace the battery.', 'Wired: check its breaker, then unscrew the button and look for a loose wire.', 'If the button is fine and the chime only hums, the chime needs cleaning or replacing.', 'Video doorbell offline: restart your router, then reconnect it in its app.'], actions: [repair('Add a repair task', 'Fix the doorbell')] },
  { test: /^(?!.*\b(install\w*|add|need|require\w*|wire|wiring|replace)\b).*\bgfc?i\b/, title: 'Test or reset a GFCI outlet', text: 'One GFCI often protects several other outlets, so the one that tripped may be in another room.', steps: ['Press Reset firmly until it clicks.', 'It won’t click: unplug everything on it, check its breaker and try again.', 'To test it, press Test and check that a lamp plugged in goes out, then press Reset.'], safety: 'If it won’t reset with nothing plugged in, or Test doesn’t cut the power, have it replaced.', actions: [reminder('Remind me to test them', 'Test GFCI outlets', 180)] },
  { test: /^(?!.*\b(locked out|lost)\b).*(\b(change|replace|rekey|re key|install)\b.*\b(locks?|deadbolts?|door ?knobs?|door handles?)\b|\b(lock|deadbolt|door ?knob|door handle)\b.*\b(stuck|sticks?|sticky|stiff|hard to turn|wont|jammed|loose|broken|frozen|fell off|came off)\b|\b(stuck|stiff|sticky|jammed|loose|broken|frozen)\b.*\b(lock|deadbolt|door ?knob|door handle)\b|\bdoor wont lock\b|\bkey\b.*\b(stuck|wont turn)\b|\b(smart|keypad|electronic) lock\b|\bkeypad\b)/, title: 'Stiff, loose or old lock', text: 'Try the simple fix before you replace it.', steps: ['Stiff: spray dry graphite or PTFE lubricant into the keyhole, not oil, and work the key in and out.', 'Stiff only when the door is shut: the bolt is rubbing. Lift or push the door as you turn, then move the strike plate a little.', 'Loose handle: tighten the screws on the inside. Some hide under a cover you pry off.', 'Frozen: warm it with a hair dryer.', 'Keypad or smart lock dead: change its batteries. Many wake up if you hold a 9-volt battery to the two contacts under the keypad.', 'Want old keys to stop working? Have it rekeyed. It costs less than a new lock.'], actions: [repair('Add a repair task', 'Fix the lock'), link('Open Keys and Locks', '/property/keys')] },
  { test: /\bclean\w*\b.*\bdishwasher\b|\bdishwasher\b.*\b(film|residue|cloudy|spots?|dirty|gritty|not clean\w*|doesnt clean|isnt cleaning)\b|\b(cloudy|dirty) (dishes|glasses)\b/, title: 'Clean the dishwasher', text: 'Do this when dishes come out cloudy, gritty or smelly.', steps: ['Take out the filter at the bottom and wash it in hot, soapy water.', 'Clear the small holes in the spray arms with a toothpick.', 'Wipe the door seal and the edges the spray doesn’t reach.', 'Stand a cup of white vinegar on the top rack and run a hot cycle with nothing else in it.', 'Cloudy glasses: add rinse aid.'], actions: [reminder('Remind me every 3 months', 'Clean the dishwasher', 90)] },
  { test: /\bclean\w*\b.*\b(oven|stove|stovetop|range|cooktop|burners?|microwave)\b/, title: 'Clean the oven or stove', text: 'Let it cool first, and take the racks out.', steps: ['Spread a paste of baking soda and water inside, keeping it off the heating elements, and leave it overnight.', 'Wipe it out, spray what’s left with white vinegar, and wipe again.', 'Self-clean mode: open a window, and keep pets, birds above all, out of the kitchen.', 'Microwave: heat a bowl of water with lemon for 3 minutes, wait 5, then wipe.'], safety: 'On a gas stove, keep cleaner out of the burner holes. If a burner won’t light afterwards, let it dry fully.', actions: [reminder('Remind me every 6 months', 'Deep-clean the oven', 180)] },
  { test: /\bclean\w*\b.*\b(washer|washing machine)\b/, title: 'Clean the washing machine', text: 'Once every few months keeps it from smelling.', steps: ['Run a hot cycle with washer cleaner and no clothes.', 'Wipe the door seal and the detergent drawer.', 'Clean the drain filter, often behind a small door at the bottom front. Put a towel down first.', 'Leave the door ajar between loads so it dries out.'], actions: [reminder('Remind me every 3 months', 'Clean the washing machine', 90)] },
  { test: /\b(washer|washing machine)\b.*\b(shak\w*|vibrat\w*|walk\w*|mov(es|ing)|bang\w*|loud|nois\w*|jump\w*|thump\w*|off balance|level)\b|\blevel\b.*\b(washer|washing machine)\b/, title: 'Washer shakes or bangs', text: 'An uneven load or an uneven foot is the usual cause.', steps: ['Stop it and spread the load out. One heavy item throws it off balance.', 'Put a level on top and turn the feet until all four touch the floor, then tighten their nuts.', 'New machine: check the shipping bolts were taken out of the back.', 'Bangs when it’s empty: worn springs or shocks. Compare the repair with its age.'], actions: [repair('Add a repair task', 'Fix the shaking washer')] },
  { test: /\bdryer\b.*\b(vent|duct|lint|hose|takes (too |so |two )?(long|cycles)|not dry\w*|doesnt dry|wont dry|isnt drying)\b|\b(vent|duct|lint)\b.*\bdryer\b/, title: 'Clean the dryer vent', text: 'Clothes that take longer to dry are the usual sign. Packed lint can catch fire.', steps: ['Unplug the dryer. If it runs on gas, close its gas valve too.', 'Pull it out, take the duct off the back and vacuum it. A dryer vent brush reaches further.', 'Clean the flap outside, and check it opens when the dryer runs.', 'Use metal duct, not plastic or foil.', 'Clean the lint screen before every load.'], safety: 'Don’t run it until the duct is back on. If you smell gas, leave and call your gas company from outside.', actions: [reminder('Remind me every year', 'Clean out the dryer vent', 365)] },
  { test: /\bdefrost\w*\b|\b(frost|ice)\b.*\bfreezer\b|\bfreezer\b.*\b(frost|ice (build|buildup))\b/, title: 'Defrost a freezer', text: 'Do it when the ice is about ¼ inch thick.', steps: ['Move the food to a cooler and unplug the freezer.', 'Put towels down, open the door and set a bowl of hot water inside to speed it up.', 'Lift the ice off by hand as it loosens. Never chip it, because the coolant runs just behind the wall.', 'Wipe it dry, plug it in, and wait until it’s cold before the food goes back.', 'Frost that comes back fast usually means a worn door seal.'] },
  { test: /\b(fridge|refrigerator|freezer)\b.*\b(temp|temperature|setting|degrees)\b|\b(temp|temperature|how cold)\b.*\b(fridge|refrigerator|freezer)\b/, title: 'Fridge and freezer temperatures', text: 'Keep the fridge at 40°F or below and the freezer at 0°F.', steps: ['Check with a fridge thermometer. The dial usually only says 1 to 5.', 'Change one step at a time, and wait a day before you check again.', 'Won’t stay cold: vacuum the coils, check the door seal, and keep food away from the vents inside.'] },
  { test: /\b(flush|drain)(ing)?\b.*\b(water heater|hot water (heater|tank)|water tank)\b|\bwater (heater|tank)\b.*\b(pop\w*|rumbl\w*|knock\w*|bang\w*|crackl\w*)\b/, title: 'Flush the water heater', text: 'Once a year clears the sediment that makes a tank pop, rumble and wear out. Allow an hour.', steps: ['Electric: switch it off at the breaker. Gas: turn its dial to Pilot.', 'Close the cold-water valve on top and let it cool for a few hours.', 'Run a hose from the drain valve at the bottom to a floor drain or outside, and open a hot tap upstairs.', 'Open the drain until the water runs clear. Opening the cold valve in short bursts stirs up what’s left.', 'Close the drain and refill until the hot tap runs steady. Only then turn the power or gas back on.'], safety: 'The water can scald. An electric heater burns out if it’s switched on before the tank is full.', actions: [reminder('Remind me every year', 'Flush the water heater', 365)] },
  { test: /^(?!.*\b(wont|keeps|not|itself|no)\b).*(\b(turn|shut|switch)(ing)?\b.*\b(off|down|up)\b.*\b(water heater|hot water)\b|\b(turn|shut|switch)(ing)?\b.*\b(water heater|hot water)\b.*\b(off|down|up)\b|\b(water heater|hot water)\b.*\b(temp|temperature|setting|too hot)\b|\b(temp|temperature)\b.*\bwater heater\b)/, title: 'Turn off or adjust the water heater', text: '120°F is hot enough for most homes, and safer for children.', steps: ['Too hot or not hot enough: turn the dial a little and test again after a few hours.', 'Electric: switch it off at its breaker.', 'Gas: turn the dial on the front to Off, or to Pilot for a short break.', 'If it’s leaking, close the cold-water valve on top as well.'], safety: 'If you smell gas, don’t touch it. Leave and call your gas company from outside.' },
  { test: /^(?!.*\b(wont|doesnt|isnt|not|stopped|broken|dead)\b).*\bspace heaters?\b/, title: 'Use a space heater safely', text: 'Give it room, a wall outlet and your attention.', steps: ['Keep it 3 feet from anything that can burn: beds, curtains, sofas, paper.', 'Plug it straight into the wall, never into an extension cord or power strip.', 'Stand it on the floor where nobody will trip over it.', 'Turn it off and unplug it when you leave the room or go to bed.'], safety: 'If the plug or outlet gets hot, stop using it and have an electrician check the outlet.' },
  { test: /\bradiators?\b.*\b(bleed|hiss\w*|cold|bang\w*|knock\w*|nois\w*|leak\w*)\b|\b(bleed|hissing|cold|banging)\b.*\bradiators?\b/, title: 'Radiator trouble', text: 'A hot-water radiator that’s cold at the top has air in it.', steps: ['Turn the heat off and let it cool.', 'Hold a cloth under the small valve at one end and open it slowly with a radiator key.', 'When the hiss stops and water comes out, close it.', 'Check the boiler’s pressure gauge afterwards. About 12 to 15 psi when cold is normal.', 'Steam radiator: a short hiss is normal. If it bangs, tilt it slightly toward its pipe.'], safety: 'Never remove a radiator valve while the heat is on. Boiler work is for a technician.', actions: [repair('Add a repair task', 'Fix the radiator')] },
  { test: /\bchimney\b|\bfireplace\b/, title: 'Chimney and fireplace', text: 'Have the chimney inspected once a year, and swept when soot reaches ⅛ inch.', steps: ['Book a certified chimney sweep before the first fire of the season.', 'Open the damper before you light it, and close it once the ashes are cold.', 'Burn only dry, seasoned wood.', 'Gas fireplace won’t light: check its wall switch or remote battery, then follow the label for the pilot.', 'Keep ashes in a lidded metal can outside, away from the house.'], safety: 'If you smell gas, leave and call from outside. Smoke that comes into the room means a blocked flue: put the fire out and don’t use it until it’s checked.', actions: [reminder('Remind me every year', 'Have the chimney inspected', 365)] },
  { test: /\bwater softener\b/, title: 'Water softener', text: 'Most need salt every month or two.', steps: ['Keep the salt at least half full, and always above the water.', 'Use salt pellets or crystals made for softeners.', 'If the level never drops, a hard crust has formed on top. Break it up with a broom handle.', 'Set the hardness number to match your water. Your water company can tell you.'], actions: [reminder('Remind me every month', 'Check the water softener salt', 30)] },
  { test: /\bextinguishers?\b/, title: 'Fire extinguisher', text: 'Keep one in the kitchen near the way out, and one on each floor.', steps: ['Check that the needle is in the green, and that nothing is stacked in front of it.', 'Replace it after any use, when the needle leaves the green, or by the date on its label.', 'To use it: pull the pin, aim at the base of the fire, squeeze the handle and sweep side to side.'], safety: 'Only fight a small fire, with a clear way out behind you. Otherwise get out and call 911.', actions: [reminder('Remind me every year', 'Check the fire extinguisher', 365)] },
  { test: /^(?!.*\b(chirp\w*|beep\w*|last|test|testing)\b).*\b(where|how many|do i need|should i (have|get|put)|install|place|mount)\b.*\b(smoke|co|carbon monoxide) (alarms?|detectors?)\b/, title: 'Where smoke and CO alarms go', text: 'Smoke alarms: in every bedroom, outside each sleeping area and on every level, basement included.', steps: ['Put them on the ceiling, or high on a wall.', 'Keep them at least 10 feet from the stove, so cooking doesn’t set them off.', 'CO alarms: on every level and outside each sleeping area.', 'Linked alarms are best. When one sounds, they all do.'], actions: [reminder('Remind me to test them', 'Test smoke alarms', 30)] },
  { test: /\b(internet|wi ?fi|router|modem)\b.*\b(down|out|slow|not work\w*|isnt working|wont|doesnt|stopped|drop\w*|offline|keeps|weak|bad)\b|\b(no|slow|weak|bad) (internet|wi ?fi)\b|\b(reset|restart|reboot)\b.*\b(router|modem|wi ?fi|internet)\b/, title: 'Internet or Wi-Fi is down', text: 'A restart fixes most of it.', steps: ['Unplug the modem and router and wait 30 seconds. Plug in the modem, then the router, and give them five minutes.', 'Use your phone’s mobile data to check your provider’s site for an outage.', 'Weak in one room: move the router higher and nearer the middle of the home, or add a mesh unit.', 'Only one device: forget the network on it and join again.'] },
  { test: /\binsurance\b.*\b(claim|cover\w*)\b|\b(claim|cover\w*)\b.*\binsurance\b|\bfile a claim\b/, title: 'Make an insurance claim', text: 'Sudden damage, like a burst pipe, is usually covered. Slow leaks, wear and floodwater from outside usually aren’t, so check your policy.', steps: ['Stop more damage from happening, and keep the receipts for it.', 'Take photos and video before you clean up or throw anything out.', 'Call your insurer’s claims line soon. Write down the claim number and who you spoke to.', 'List what was damaged and what it cost. The insurance inventory shows what you’ve saved.'], actions: [link('Open the inventory', '/property/belongings'), link('Find my policy', '/records?show=paperwork')] },
  { test: /\b(repair|fix) (it |this |them )?or (replace|buy|get a new)\b|\breplace (it |this )?or (repair|fix)\b|\bkeep (on )?(fixing|repairing)\b|\b(fix|repair)\w*\b.*\bor\b.*\b(replac\w*|buy\w*|new one)\b|\bworth (fixing|repairing|replacing)\b|\bshould i (replace|buy a new|get a new)\b|\btime (for a new|to replace)\b/, title: 'Repair it or replace it?', text: 'A common rule: replace it when it’s past half its usual life and the repair costs more than half the price of a new one.', steps: ['Check the warranty first. The repair may be free.', 'Most fridges, washers, dryers and dishwashers last 9 to 13 years.', 'Furnaces last 15 to 20 years, and tank water heaters 8 to 12.', 'Ask what else is likely to fail soon before you pay for a big repair.'], actions: [link('What will need replacing next', '/property/replacements'), link('Open my warranties', '/records?show=warranties')] },
  { test: /\b(weird|strange|bad|funny|odd|chemical|awful|terrible|horrible|fishy|gross) (smell|odou?r)\b|\b(house|home|room|it) (smells|stinks)( (bad|weird|funny|strange|awful|terrible))?$|^((what is |whats )?(that|this|the|a) )?(smell|smells|odou?r)( in (my|the) (house|home|kitchen|room))?$/, title: 'What does it smell like?', text: 'The kind of smell tells you what to do.', steps: ['Rotten eggs or gas: leave now, and call your gas company or 911 from outside.', 'Burning, fishy or hot plastic: wiring may be overheating. Switch that circuit off and call an electrician. If you see smoke, leave and call 911.', 'Sewage: run water for a minute in drains you rarely use. If it stays, call a plumber.', 'Musty: look for a leak or damp, then clean up the mold.'], actions: [CALL_911] },
  { test: /^((what is |whats )?(that|this|the|a) )?((weird|strange|funny|odd|loud) )?(noises?|sounds?)( (in|from) (my|the) (house|home|walls?|attic|ceiling))?$|\b(weird|strange|funny|odd) (noise|sound)s?\b(?!.*\b(washer|dryer|fridge|refrigerator|dishwasher|furnace|ac|heater|disposal|pipes?)\b)|\b(noise|noises|scratching)\b.*\b(walls?|attic|ceiling)\b/, title: 'What does it sound like?', text: 'The kind of noise usually gives it away.', steps: ['Hissing near a gas pipe or meter: leave now, and call your gas company or 911 from outside.', 'Buzzing or crackling from an outlet, a switch or the panel: turn that circuit off and call an electrician.', 'A chirp about once a minute: a smoke or CO alarm needs a battery.', 'A bang when water shuts off: water hammer in the pipes.', 'Scratching in a wall or the attic: probably mice or squirrels.'], actions: [CALL_911] },
  { test: /toilet.*(run(s|ning)|wont stop|keeps (filling|going)|hiss)|running toilet/, title: 'Toilet keeps running', text: 'Usually the flapper or the float, and both are cheap to fix.', steps: ['Lift the tank lid and press the flapper down. If the water stops, the flapper is worn: take the old one to the store to match it.', 'If water is running into the overflow tube, lower the float until it stops about an inch below the top.', 'Check the chain isn’t caught or too tight.', 'To stop the water meanwhile, turn the valve behind the toilet clockwise.'], actions: [repair('Add a repair task', 'Fix the running toilet')] },
  { test: /(low|weak|no|bad|poor) (water )?pressure|water pressure|\bshower ?head\b.*\b(clog\w*|block\w*|spray\w*|weak)\b|\b(clogged|blocked|weak) shower ?head\b|\baerator\b/, title: 'Low water pressure', text: 'First work out whether it’s one tap or the whole house.', steps: ['One tap: unscrew the aerator or shower head and soak it in vinegar to clear mineral build-up.', 'Whole house: check the main shutoff is fully open.', 'Ask a neighbor. If theirs is low too, call your water company.', 'A sudden drop with no cause can mean a hidden leak. Check for damp spots and a meter that moves with every tap off.'], safety: 'If you suspect a hidden leak, close the main shutoff and call a plumber.', actions: [repair('Add a repair task', 'Fix the low water pressure')] },
  { test: /disposal.*(jam|stuck|hum|wont|not)|(jam|stuck|hum).*disposal/, title: 'Garbage disposal jammed', text: 'A hum with no spin means something is stuck.', steps: ['Switch it off, and turn it off at the breaker or unplug it.', 'Look inside with a flashlight and lift the object out with tongs.', 'Turn the hex socket under the unit back and forth with an Allen wrench until it moves freely.', 'Restore the power, press the red reset button underneath, and test it with cold water running.'], safety: 'Never put your hand in the disposal, even with the power off.' },
  { test: /garage door/, title: 'Garage door trouble', text: 'Check the simple things before calling anyone.', steps: ['Won’t close: clear and wipe the two small sensors near the floor, and check they point at each other.', 'Remote doesn’t work but the wall button does: replace the remote’s battery.', 'Opener is dead: check its outlet and breaker.', 'Noisy: use garage door lubricant on the hinges and rollers.'], safety: 'Don’t touch the springs or cables. They’re under high tension and can cause serious injury. If one is broken, leave the door shut and call a professional.' },
  { test: /(squeak|squeaky|creak|creaking).*(door|hinge|floor|stair)|(door|hinge|floor|stair).*(squeak|creak)/, title: 'Squeaks', text: 'Friction is the cause, and it’s a quick fix.', steps: ['Door: tap out one hinge pin at a time, wipe it, coat it with silicone lubricant and put it back.', 'Floor: work powdered graphite or talc into the gap between boards.', 'If a floor also sags or feels soft, have it looked at before covering it up.'] },
  { test: /^(?!.*\b(fridge|refrigerator|freezer|oven|dishwasher|washer|dryer|microwave|car)\b).*door.*(stick|wont (close|shut|latch)|rub)/, title: 'Door sticks or won’t latch', text: 'Loose hinges are the most common cause.', steps: ['Tighten every hinge screw. If one spins, use a 3-inch screw that reaches the framing.', 'Mark where the door rubs, then sand that edge lightly and seal the bare wood.', 'If the latch misses, move the strike plate slightly.'], safety: 'Several doors sticking at once, with new wall cracks, can mean the house is moving. Ask a structural professional.' },
  { test: /(hole|dent|crack).*(wall|drywall|ceiling|plaster)|\bcracks? (next|above|over|around|near|by|below|under)\b.*\b(window|door)|(patch|repair|fix).*(wall|drywall|plaster)/, title: 'Patch a wall', text: 'Match the method to the size.', steps: ['Nail holes: fill with spackle, let it dry, sand and paint.', 'Up to a few inches: cover with a self-adhesive mesh patch, then two or three thin coats of joint compound.', 'Bigger: cut a clean square and screw in a new piece of drywall with backing.', 'Prime before painting so the patch doesn’t show.'], safety: 'In homes built before 1978, test for lead paint before sanding. Cracks that are wide, growing or stair-stepped need a structural professional.' },
  { test: /\bmou?ld\b|mildew|musty/, title: 'Mold or a musty smell', text: 'Mold comes back until the damp stops, so find the water first.', steps: ['Fix the leak or condensation feeding it.', 'Small patches on hard surfaces: scrub with detergent and water, then dry fully.', 'Throw out soaked carpet, ceiling tile or drywall that has grown mold.', 'Run the bathroom fan for 20 minutes after showers, and keep humidity under about 50%.'], safety: 'Wear gloves, goggles and an N95 mask. For more than about 10 square feet, sewage, or anyone with breathing problems, call a professional. Never mix bleach with ammonia or other cleaners.' },
  { test: /\b(ants?|mice|mouse|rats?|roach(es)?|cockroach(es)?|termites?|spiders?|wasps?|bees?|hornets?|bed ?bugs?|pests?|bugs|rodents?|squirrels?|raccoons?|fruit fl(y|ies)|flies|gnats?|moths?|silverfish|fleas?|mosquito(es)?|centipedes?|stink ?bugs?|bats)\b/, title: 'Pests', text: 'Take away food, water and the way in.', steps: ['Store food in sealed containers and clear crumbs and standing water.', 'Seal gaps around pipes, vents and doors. Mice fit through a hole the size of a dime.', 'Use bait or traps where you see activity, away from children and pets.', 'Fruit flies and gnats: clear away ripe fruit, scrub the drains, and set out a cup of vinegar with a drop of dish soap.', 'Note where and when you see them. It helps an exterminator a lot.'], safety: 'Call a professional for termites, bed bugs, or a wasp or bee nest near the house. Anyone with a sting allergy should stay well away.', actions: [repair('Add a task', 'Deal with pests')] },
  { test: /roof.*(leak|drip|missing|shingle|damage)|(leak|drip).*roof/, title: 'Roof leak', text: 'Limit the damage inside first. The roof itself can wait for dry weather.', steps: ['Move belongings and put a bucket under the drip.', 'If the ceiling is bulging, keep everyone out from under it.', 'Take photos inside and out, from the ground, for insurance.', 'Call a roofer, and ask about a temporary tarp if more rain is coming.'], safety: 'Stay off a wet or damaged roof. If water is near lights or outlets, switch that circuit off if you can reach the panel from a dry spot.', actions: [repair('Add a repair task', 'Repair the roof leak'), link('Find my insurance', '/records?show=paperwork')] },
  { test: /(light|lights|lamp|bulb).*(flicker|dim|buzz)|flicker/, title: 'Flickering lights', text: 'One light is usually simple. Several is not.', steps: ['One light: switch it off, let it cool and tighten or replace the bulb.', 'On a dimmer: check the bulb is a dimmable one.', 'Several lights, or a whole room: call an electrician.'], safety: 'Warm switches, buzzing or a burning smell mean a loose connection. Turn that circuit off and call an electrician. If you see smoke or fire, leave and call 911.', actions: [repair('Add a repair task', 'Check the flickering lights')] },
  { test: /thermostat.*(blank|dead|\bnot\b|wont|doesnt|isnt|batter|offline|disconnect|wi ?fi)|batter.*thermostat/, title: 'Thermostat is blank or not responding', text: 'It’s often just the batteries.', steps: ['Replace the batteries, if it has them.', 'Check the furnace switch is on and its breaker hasn’t tripped.', 'Make sure the furnace door panel is fully shut. Many won’t run without it.', 'Offline: restart your router, then join the thermostat to the Wi-Fi again in its settings.', 'If it’s still blank, call an HVAC technician.'] },
  { test: /(drain|sink|dishwasher|washer|washing machine|disposal|bathroom).*(smell|stink|odor)|(smell|stink)s?.*(drain|sink|dishwasher|washer|washing machine|disposal|bathroom)|sewer smell|smells like sewage/, title: 'Smelly drain or washer', text: 'Dry traps and trapped gunk cause most of it.', steps: ['Run water for a minute in any drain you rarely use. A dry trap lets sewer gas in.', 'Sink: scrub the stopper and flush with hot water.', 'Dishwasher: clean the filter at the bottom.', 'Front-load washer: wipe the door seal, run a hot empty cycle and leave the door ajar.'], safety: 'A rotten-egg smell can be gas. If you’re not sure it’s the drain, leave and call your gas company from outside. A sewage smell that won’t go away needs a plumber.' },
  { test: /condensation|humid(ity)?|damp\b|sweating windows|\bfogg(y|ed)\b.*\bwindows?\b|\b(ice|frost|fog|moisture)\b.*\b(on|inside|between)\b.*\bwindows?\b|\bwindows?\b.*\b(fogg\w*|frost\w*|sweat\w*)\b/, title: 'Damp and condensation', text: 'Aim for 30 to 50% humidity indoors.', steps: ['Run kitchen and bathroom fans while cooking and showering.', 'Check the dryer vents outside, not into the house.', 'Use a dehumidifier in a damp basement.', 'Outside, make sure gutters and soil carry water away from the walls.'] },
  { test: /^(?!.*\bwindow (unit|ac|air)\b|.*\bcracks? (next|above|over|around|near|by|below|under)\b).*(\bcrack (in|on) (the|my|a) window\b|\bwindows?\b.*\b(stuck|sticks?|stick|wont|doesnt|hard to|open|close|shut|painted|broken?|crack\w*|fell|lock|screen)\b|\b(broken|cracked|stuck|open)\b.*\bwindows?\b|\b(window|door) screens?\b|\bscreen (door|window)\b|\b(problem|trouble|issue) with (my|the|our) (\w+ )?windows?$)/, title: 'Window trouble', text: 'Most stuck windows only need cleaning.', steps: ['Stiff: vacuum the tracks, then spray them with silicone, not oil.', 'Painted shut: run a utility knife along the seam, then tap around the frame with your palm.', 'Won’t stay up: the balance or cord inside has worn out. Don’t leave it where it could drop on someone.', 'Cracked glass: tape over it and keep people away until it’s replaced.', 'Torn screen: press new mesh into the frame’s groove with a spline roller. Hardware stores sell the kit.'], actions: [repair('Add a repair task', 'Fix the window')] },
  { test: /(draft|drafty|draughty)|(lower|reduce|cut|save).*(bill|energy|electric|heating)|(energy|electric|gas|heating|power|utility) bill|save energy/, title: 'Lower your energy bills', text: 'Start with the cheap fixes.', steps: ['Seal gaps around doors and windows with weatherstripping and caulk.', 'Change the HVAC filter every one to three months.', 'Set the thermostat back at night and when you’re out.', 'Set the water heater to 120°F.', 'Ask your utility about a home energy audit. Many are free or discounted.'], actions: [reminder('Add a filter reminder', 'Replace the HVAC air filter', 90)] },
  { test: /(change|replace|swap|install).*(hvac|furnace|air|ac) .*filter|what (size|kind).*filter|\bfilter size\b|\b(hvac|furnace|air|ac) (\w+ )?filter\b.*\b(dirty|clogged|black|old)\b|\b(dirty|clogged) (hvac |furnace |air |ac )*filter\b|^(?!.*\b(dryer|lint|dishwasher|washer|water|fridge|refrigerator|pool|vacuum|hood|coffee)\b).*(\b(change|replace|clean|swap)\w* (a |the |my |our )?(air )?filters?$|\bfilter\b.*\b(due|needs?|dirty|clogged)\b)/, title: 'Change the HVAC filter', text: 'It takes about five minutes.', steps: ['Turn the system off at the thermostat.', 'Slide out the old filter. Its size is printed on the frame, like 16x25x1.', 'Slide the new one in with the arrow pointing toward the furnace or air handler.', 'Turn the system back on, and write the date on the frame.'], actions: [reminder('Remind me every 3 months', 'Replace the HVAC air filter', 90)] },
  { test: /^(?!.*\b(wont|not|isnt|doesnt|stopped|blank|dead|no|cant|filter)\b).*(\b(set|program\w*|use|adjust|turn (up|down|on|off)|lower|raise)\b.*\b(thermostat|heat|heating|ac|a\/c|air condition\w*)\b|\b(install|replace|change|hold|schedule)\b.*\bthermostat\b|\bwhat (temp|temperature)\b.*\b(house|home|thermostat|heat|ac|night|winter|summer)\b)/, title: 'Set the thermostat', text: '68°F when you’re home and awake is a good place to start in winter.', steps: ['Asleep or out: 7 to 10 degrees lower in winter, or higher in summer. Eight hours a day of that can save up to 10% a year.', 'To stop it following its schedule, press Hold. Press Run or Resume to go back.', 'To turn the heat or AC off, set the mode to Off.', 'With a heat pump, keep it steady unless your thermostat is made for one.', 'Replacing it: switch the system off at the breaker, and photograph the wires before you undo them.'] },
  { test: /(reset|flip|trip).*breaker|breaker.*(reset|flip)/, title: 'Reset a breaker', text: 'Reset it once. If it trips again, leave it off.', steps: ['Unplug or switch off what was running on that circuit.', 'Find the breaker sitting between On and Off.', 'Push it firmly to Off, then back to On.', 'Plug things back in one at a time to find the cause.'], safety: 'Don’t touch the panel if it’s wet, hot, buzzing or smells burnt. A breaker that trips again needs an electrician.', actions: [link('Where is my panel?', '/property/safety')] },
  { test: /(test|check).*(smoke|co|carbon monoxide) (alarm|detector)/, title: 'Test your alarms', text: 'Once a month, one minute each.', steps: ['Hold the Test button until it sounds.', 'Replace the battery if it’s weak or chirping.', 'Check the date on the back. Replace smoke alarms after 10 years, and CO alarms when their label says.', 'You want one on every level and near where people sleep.'], actions: [reminder('Add a monthly reminder', 'Test smoke alarms', 30)] },
  { test: /(hang|mount).*(picture|tv|shelf|shelves|mirror|art|television)|find (a )?stud/, title: 'Hang something heavy', text: 'Find the stud first.', steps: ['Use a stud finder. Studs are usually 16 inches apart.', 'Screw heavy things, like a TV or loaded shelf, into studs.', 'For lighter things between studs, use anchors rated above the weight.', 'Mark with a level before you drill.'], safety: 'Don’t drill straight above or below outlets and switches, where wires often run.' },
  { test: /\b(storm(?! (door|window|drain))|hurricane|tornado|blizzard|power cut)\b|severe weather/, title: 'Get ready for a storm', text: 'Follow official alerts first. If you’re told to leave, go.', steps: ['Bring in or tie down anything the wind could throw.', 'Charge phones, and set out flashlights, water and medication.', 'Clear gutters and drains, and test the sump pump.', 'Photograph each room for insurance.', 'Know where your water and power shutoffs are.'], safety: 'Never run a generator or grill indoors, in a garage or near windows. Carbon monoxide kills.', actions: [link('Shutoffs and safety', '/property/safety')] },
  { test: /\b(keep|prevent|stop|protect|insulat\w*|wrap)\b.*\bpipes?\b.*\b(freez\w*|frozen|cold|winter)\b|\b(insulat\w*|wrap)\b.*\bpipes?\b|\b(ready|prepare|prep|protect|before|coming)\b.*\b(freezing (weather|temperatures?|temps?|nights?)|cold (snap|front|wave)|hard freeze)\b/, title: 'Keep pipes from freezing', text: 'Do this before a night in the low 20s°F or colder.', steps: ['Keep the heat at 55°F or higher, even when you’re away.', 'Open the cabinet doors under sinks on outside walls.', 'On the coldest nights, let those taps drip.', 'Disconnect garden hoses, then shut off and drain the outdoor taps.', 'Put foam sleeves on pipes in the attic, basement, garage and crawl space.'], actions: [project('Plan pipe insulation', 'Insulate exposed pipes'), link('Where is my shutoff?', '/property/safety')] },
  { test: /winteri[sz]e|(ready|prepare|prep) for (the )?(winter|cold)|winter (checklist|jobs|chores|prep)|\b(things|what|jobs|chores|list|maintenance)\b.*\b(before|for) (the )?winter\b/, title: 'Get ready for winter', text: 'Do these before the first hard freeze.', steps: ['Disconnect garden hoses and drain outdoor taps.', 'Have the heating serviced and change the filter.', 'Insulate pipes in unheated spaces.', 'Clean the gutters once the leaves are down.', 'Seal drafts, and test smoke and CO alarms.'], actions: [link('This season’s jobs', '/property/season')] },
  { test: /\b(just|we|i) moved\b|\bbought (a |our |my |this )?(\w+ )?(house|home|place|condo|townhouse)\b|new (house|home)(?! (security|theater|gym|office|warranty|insurance|phone))\b|new homeowner|first (house|home)|moving in/, title: 'New to this home?', text: 'Do these in the first week or two.', steps: ['Find the water, power and gas shutoffs and save where they are.', 'Change or rekey the locks.', 'Test every smoke and CO alarm.', 'Change the HVAC filter.', 'Photograph the labels on your furnace, water heater and appliances.', 'Save your inspection report and closing papers in Records.'], actions: [link('Start the Health Check', '/property/health')] },
  { test: /\b(gas|electric(ity|al)?|power|water|sewer|utility) (company|provider)\b/, title: 'Call your utility', text: 'The number is on your bill and on the company’s website. Save it, and it’s here next time.', safety: 'If you smell gas, leave first. Then call 911 or the gas company from outside.', actions: [link('Save the number', '/records?new=contractor')] },
  { test: /\brecall(s|ed)?\b/, title: 'Check for a recall', text: 'Search the brand and model at cpsc.gov/Recalls.', steps: ['The model and serial numbers are usually on a label inside the door, on the back or near the base.', 'If it’s on the list, stop using it and follow the notice.', 'Register new appliances with the maker, so they can reach you.'] },
  { test: /\bpermits?\b/, title: 'Do I need a permit?', text: 'Your city or county building department decides, and a quick call is free.', steps: ['Often needed: structural changes, additions, decks, new wiring or plumbing, roofs and water heaters.', 'Often not needed: painting, flooring and swapping like-for-like fixtures.', 'Keep the permit and final inspection. Buyers and insurers ask for them.'], actions: [link('Save a permit', '/records?new=permit')] },
  { test: /\b(asbestos|radon|lead (paint|pipes?))\b/, title: 'Lead, asbestos and radon', text: 'You can’t tell by looking, so test first.', steps: ['Lead paint: likely in homes built before 1978.', 'Asbestos: possible in older insulation, floor tiles and popcorn ceilings. Leave it undisturbed.', 'Radon: test with an inexpensive kit from a hardware store.'], safety: 'Don’t sand, scrape or tear out suspect material. Use a certified professional to test and remove it.' },
  {
    test: /\b(add|install|put in|replace|move|relocate|wire|run|upgrade|extend|cap|need|require\w*)\b.*\b(outlets?(?! (cover|plate|plug))|light switch(es)?(?! (cover|plate))|dimmers?|light fixtures?|chandeliers?|breakers?|electrical panel|circuits?|wiring|gas (line|pipe|valve)s?)\b|\b(remove|knock (down|out)|take (down|out)|tear (down|out)|move|open up) (a|the|this|that|an|my|our) (\w+ )?walls?( (between|in|to|myself|and|that|without)\b.*)?$|load ?bearing|\b(fix|replace|repair|install)\b.*\bshingles?\b|\b(refrigerant|freon)\b/,
    title: 'Have a licensed professional do this',
    text: 'Mistakes with wiring, gas, roofs or walls that hold the house up can hurt someone.',
    steps: ['Get two or three written quotes, and check each license and insurance.', 'Ask whether the work needs a permit, and who will get it.', 'Save the quote and their details here, so you can find them later.'],
    actions: [repair('Add it as a task', ''), link('Contractors I’ve saved', '/records?show=contractors')],
  },
];

const WHO =
  '(?:he|she|someone|somebody|dad|daddy|father|mom|mommy|mother|husband|wife|partner|son|daughter|kids?|child|children|baby|toddler|brother|sister|grand(?:ma|pa|mother|father|son|daughter)|uncle|aunt|friend|neighbou?r|roommate|man|woman|person|guy)';
const BODY = '(?:my|his|her|their) (?:leg|arm|hand|foot|head|neck|chest|fingers?)';
const IS = '(?: (?:is|are|am|was|has|had|just|suddenly|now|still|got))*';
/** Someone badly hurt. "The fan is not moving" and "the bill gave me a heart attack" are not. */
const HURT = new RegExp(
  [
    `\\b${WHO}s?${IS} (?:(?:not|isnt|arent|stopped) moving(?! (?:out|in|into|to|back|away|on|forward|the|my|our|his|her|their|it|any|until|here|there)\\b)|wont wake(?: up)?)\\b`,
    `\\b(?:${WHO}s?|im?|ive)${IS} (?:collapsed|passed out|choking|drowning|(?:cant|cannot) (?:breathe|get up(?! (?:on|to|there|the)\\b)))\\b`,
    `\\b(?:${WHO}|i|worker|roofer|plumber|electrician|contractor|handyman) (?:\\w+ )?fell (?:off|from|down|through|out of)\\b.*\\b(?:ladder|roof|stairs|steps|attic|ceiling|tree|balcony|deck|window|scaffold\\w*)\\b`,
    `\\b(?:${WHO}s?|im?|${BODY})${IS} (?:trapped|pinned|crushed|stuck) (?:under|beneath|between|against)\\b|\\bgarage door\\b.*\\bon ${BODY}\\b`,
    '\\bunconscious\\b|\\b(?:not|isnt|arent|stopped) breathing\\b|\\bchest pains?\\b|\\bhaving a (?:heart attack|stroke|seizure)\\b|\\bbleeding (?:badly|a lot|heavily|everywhere)\\b|\\b(?:wont|cant) stop (?:the )?bleeding\\b',
  ].join('|'),
);

/** Checked right after the emergency guides, so "what do I do next?" can't turn these into a list of jobs. */
const DANGER: Phrase[] = [
  {
    test: HURT,
    title: 'If someone is badly hurt',
    text: 'Call 911 now, and stay with them.',
    steps: ['Don’t move them, unless they’re in danger where they are.', 'Not breathing? Push hard and fast in the middle of the chest. The 911 operator will talk you through it.', 'Bleeding badly? Press hard on it with a clean cloth, and keep pressing.'],
    safety: 'Look out for what hurt them. Don’t touch someone who is still touching a wire, an outlet or a plugged-in machine.',
    actions: [CALL_911],
  },
  {
    test: /\bwater heater\b.*\b(steam\w*|boiling)\b(?! (shower|room|mop|cleaner))|\b(steam\w*|boiling)\b(?! (shower|room|mop|cleaner)).*\bwater heater\b/,
    title: 'Water heater overheating',
    text: 'Steam means the water inside is far too hot, and the tank could burst.',
    steps: ['Get everyone out of the room, and stay away from the tank and its pipes.', 'If you can reach it without going near the steam, turn off its breaker, or the gas valve on the pipe that feeds it.', 'Still steaming, or you can’t turn it off? Leave the house and call 911.', 'Don’t use it again until a plumber has checked it.'],
    actions: [CALL_911],
  },
  // A wire outside comes before a hot outlet: "live wire in my yard" is about the wire.
  {
    test: /\b(power|electric(al)?|utility) ?(lines?|wires?|cables?)\b.*\b(down|fell|fallen|hanging|sagging|on the ground)\b|downed (power ?|electrical )?(lines?|wires?|cables?)|\b(wires?|cables?)\b(?! (fence|mesh|shel|rack)).*\b(down|fell|fallen|hanging)\b.*\b(outside|yard|driveway|street|road|pole|storm|sidewalk)\b|\b(outside|yard|driveway|street|storm|tree)\b.*\b(wires?|cables?)\b.*\b(down|fell|fallen|hanging)\b|\blive wires?\b.*\b(yard|outside|street|road|driveway|sidewalk|lawn|ground|tree)\b|\bpower ?lines?\b.*\b(lying|laying|snapped|across (my|our)|on (my|our|the) (car|truck|van|roof|house|fence|lawn|driveway))\b/,
    title: 'A wire down or hanging outside',
    text: 'Treat every wire as live.',
    steps: ['Stay at least 35 feet away, and keep people and pets away too.', 'Don’t touch anything the wire is touching, like a fence, a tree or a car.', 'Call 911, then your power company.'],
    safety: 'If it’s touching a car you’re in, stay inside and call 911.',
    actions: [CALL_911],
  },
  {
    test: /^(?!.*\bbill\b).*(electric(al)? shock|\b(got|get|gets|getting|gave me|gives me|giving me|felt) (a |an |small |little |slight |mild |electric )*(shock(ed|s)?|zap(ped|s)?)\b|(shock(ed|s)|zap(ped|s)) me)|\belectrocut|\bzapp(ed|ing)\b|\btingl\w*\b.*\btouch|\btouch\w*\b.*\btingl|\b(outlet|light switch|plug|socket|extension cord|power strip|breaker|(breaker|fuse) box|electrical panel)s?( (behind|by|near|next to|under|above|in|on|for|over|beside) (\w+ ){0,2}\w+)? (is|are|feels?|gets?|getting|keeps getting|looks?) (\w+ ){0,2}(hot|warm|burnt|scorched|melted|melting|buzzing|humming|crackling)\b(?! (tub|water|plate))|\b(outlet|switch|plug|socket|cord|power strip)s? (\w+ )?(melted|melting|scorched)\b|\b(outlet|switch|plug|socket)s?\b.*\b(black|burn|scorch) marks?\b|\b(black|burn|scorch) marks?\b.*\b(outlet|switch|plug|socket)s?\b|^(?!.*\bhid(e|ing)\b).*\b(live|exposed|bare) wir(es?|ing)\b/,
    title: 'A shock, or a hot outlet or switch',
    text: 'That can be a loose wire, which can start a fire. Stop using it now.',
    steps: ['Don’t touch it again, and keep children and pets away.', 'Switch off its breaker, if the panel is dry and you can reach it safely.', 'Leave it off until a licensed electrician has checked it.'],
    safety: 'If someone was badly shocked, or you see smoke or sparks, call 911. Don’t touch a person who is still in contact with electricity.',
    actions: [CALL_911, repair('Add a repair task', 'Electrician: check the outlet or switch')],
  },
  {
    test: /^(?!.*\b(mice|mouse|rats?|roach(es)?|ants?|squirrels?) (\w+ )?(ate|eat|eating|chewed|drank|got into)\b).*\b(drank|drunk|swallow(ed|ing)?|ate|eaten|ingested|licked|got into)\b.*\b(bleach|cleaners?|drano|detergent|pods?|antifreeze|paint|thinner|poison|pesticide|insecticide|bait|weed ?killer|batter(y|ies)|magnets?|mothballs?|ammonia|chemicals?|glue|gasoline|kerosene|coolant|(washer|brake|transmission) fluid|motor oil|lighter fluid|fertilizer|pills?|medicine)\b/,
    title: 'If someone swallowed something harmful',
    text: 'Call Poison Help now at 1-800-222-1222. It’s free, day or night.',
    steps: ['Don’t make them throw up.', 'Keep the bottle or package, so you can read out what’s in it.', 'For a pet, call your vet or an emergency animal hospital.'],
    safety: 'If they collapse, have a seizure, have trouble breathing or can’t be woken, call 911 instead.',
    actions: [POISON_HELP, CALL_911],
  },
  {
    test: /\bbleach (and|with|plus) (\w+ )?(ammonia|vinegar|acid|windex|rubbing alcohol|peroxide|(\w+ )?cleaner)\b|\b(ammonia|vinegar|acid|windex|rubbing alcohol|peroxide|cleaner) (and|with|plus) (\w+ )?bleach\b|\bmixed (\w+ ){0,2}(chemicals|cleaners|cleaning products)\b|\b(bleach|chemical|cleaner) fumes\b/,
    title: 'Fumes from mixed cleaners',
    text: 'Get everyone into fresh air now. Bleach mixed with another cleaner can make a poisonous gas.',
    steps: ['Leave the area. Don’t stay to clean it up.', 'Once you’re in fresh air, call Poison Help at 1-800-222-1222 and follow what they tell you.'],
    safety: 'If anyone has trouble breathing, collapses or can’t be woken, call 911.',
    actions: [POISON_HELP, CALL_911],
  },
];

const MAINTENANCE_SOURCE = 'Domora guides · typical schedule, check your manual';

/** "How often should I…": from the same schedules the task form suggests. */
function howOften(q: string): Answer | null {
  if (!/how (often|frequently)|when (should|do) (i|we) (need to )?(change|clean|flush|rotate|test|service|check|replace .*(filter|batter|alarm|detector))/.test(q)) return null;
  const job = commonJob(q);
  if (!job) return null;
  return {
    title: job.name,
    text: `${repeatText(job)} is typical.${job.category === 'vehicle' ? ' Your owner’s manual has the exact figure.' : ''}${job.notes ? ` ${job.notes}` : ''}`,
    source: MAINTENANCE_SOURCE,
    actions: [jobReminder(job.name ?? 'Maintenance', job)],
  };
}

/** Where each shutoff usually is, and how to use it. */
const SHUTOFF = {
  'water-shutoff': {
    name: 'main water shutoff',
    look: 'Look near the water meter, where the pipe enters the house, or in the basement, garage or crawl space.',
    how: ['Round handle: turn it clockwise until it stops. Lever: give it a quarter turn, so it sits across the pipe.', 'Open the lowest tap in the house to let out what’s left in the pipes.'],
    safety: undefined,
  },
  'gas-shutoff': {
    name: 'gas shutoff',
    look: 'It’s usually on the pipe beside the gas meter.',
    how: ['Use a wrench to give the valve a quarter turn, so it sits across the pipe.', 'Leave it off. The gas company has to turn it back on.'],
    safety: 'Only touch the gas shutoff if the gas company or firefighters tell you to.',
  },
  'electrical-panel': {
    name: 'electrical panel',
    look: 'Look in the garage, basement, a hallway closet or on an outside wall.',
    how: ['Switch off the small breakers one at a time, then the big main one.', 'To bring the power back, do the main one first, then the small ones.'],
    safety: 'Don’t touch the panel if it’s wet, hot or buzzing. Call your power company instead.',
  },
};

const PANEL = '(?:electrical|electric|breaker|fuse|power) (?:panel|box)';
/** The shutoff as a thing: "water shutoff", "main valve", "breaker box". */
const SHUTOFF_PLACE = new RegExp(`\\b(?:water|gas|main|power|house) shut ?offs?\\b|\\bshutoffs?\\b|\\bshut ?off valves?\\b|\\bmain (?:water |gas )?(?:valve|breaker)\\b|\\bwater main\\b|\\b${PANEL}\\b|^(?:where is|wheres) (?:the|my|our) panel$`);
/** Turning off the whole home's supply, in either order, with nothing else named after it. */
const TURN_OFF = /\b(?:turn|shut|switch|cut)(?:t?ing)?(?: off)?(?: (?:the|my|our|all))*(?: main)? (?:water|gas|power|electricity)(?: (?:main|supply|off|completely|quickly|fast|now|to|at|in|for|the|my|our|whole|entire|house|home|an|emergency))*$/;
/** A fault, a change to it, or only one fixture: those have their own answers. */
const NOT_THE_MAIN =
  /\b(stuck|seized|jammed|leak\w*|drip\w*|brok\w*|break|wont|doesnt|isnt|not|keeps?|itself|why|back on|replac\w*|install\w*|add|upgrade|wire|move|moving|relocate|cover|hide|paint|label|map|hot|warm|buzz\w*|humm?\w*|burn\w*|smell\w*|alarm|toilet|sink|faucet|shower|tub|washer|washing|dishwasher|fridge|refrigerator|ice|stove|oven|range|dryer|fireplace|grill|furnace|boiler|heater|ac|outside|outdoor|garden|hose|sprinklers?|irrigation|pool|bedroom|one)\b/;

/** "Where's my water shutoff?" and "What's the Wi-Fi password?", from what was saved. */
function whereSaved(q: string, data: HomeData): Answer | null {
  const turnOff = TURN_OFF.test(q) && /\boff\b|\bcut/.test(q);
  const place = SHUTOFF_PLACE.test(q) && /\b(where|wheres|find|locat\w*|show|how (do|to)|what if|need|turn|shut|use)\b|^((the|my|our|main) )*\S+( \S+)?$/.test(q);
  if ((turnOff || place) && !NOT_THE_MAIN.test(q)) {
    if (/\bshutoffs\b|\bshut offs\b/.test(q) && !/water|gas|power|electric/.test(q)) {
      const all = SHUTOFFS.filter((s) => s.id !== 'gas-shutoff' || !noGas(data));
      return { title: 'Your shutoffs', text: 'Where you said each one is:', steps: all.map((s) => `${s.label}: ${shutoffLocation(data, s.id) ?? 'not saved yet'}`), source: 'Your home', actions: [link('Shutoffs and safety', '/property/safety')] };
    }
    const id = /gas/.test(q) ? 'gas-shutoff' : /panel|breaker|fuse|electric|power/.test(q) ? 'electrical-panel' : 'water-shutoff';
    const { name, look, how: steps, safety } = SHUTOFF[id];
    const where = shutoffLocation(data, id);
    return {
      title: `Your ${name}`,
      text: where ? `You saved: ${where}` : `You haven’t saved where your ${name} is yet. ${look}`,
      steps: turnOff || /\bhow\b/.test(q) ? steps : undefined,
      safety,
      source: where ? 'Your home' : 'Domora guides',
      actions: [link(where ? 'Shutoffs and safety' : 'Save where it is', where ? '/property/safety' : '/property/health')],
    };
  }
  const wifi = /\b(wi ?fi|internet|network)\b/.test(q);
  // "Error code E24" and "building code" aren't codes someone saved.
  const lock = [/alarm|security/, /garage/, /gate/, /\bsafe\b/, /door|lock|keypad/].find((p) => p.test(q));
  const code = /\bpass ?(word|code)s?\b|\b(alarm|gate|door|garage|lock|entry|keypad|safe|security|wi ?fi|network|access) (code|pin|combination|name)s?\b|\b(code|pin|combination) (to|for) (the|my|our)\b/.test(q);
  if ((code && !/\b(error|fault|building|zip|how (do|to)|change|reset|forgot)\b/.test(q)) || (wifi && /^(whats|what is|wheres|where is|find|show me) (the |my |our )?(wi ?fi|internet)( network| name)?$/.test(q))) {
    const wanted = wifi ? /wi.?fi|internet|router/i : /code|password|alarm|gate/i;
    // "Smoke alarm batteries" on the shopping list is not an alarm code.
    const notes = data.records.filter((r) => r.kind === 'note' && r !== findBuyRecord(data.records) && wanted.test(`${r.title} ${r.notes ?? ''}`) && (wifi || !lock || lock.test(`${r.title} ${r.notes ?? ''}`.toLowerCase())));
    // The note is linked, not shown: codes shouldn't sit in a chat on screen.
    return notes.length
      ? { text: 'You have a note that mentions it:', source: 'Your records', actions: notes.slice(0, 2).map((r) => link(`Open ${r.title}`, `/records/${r.id}`)) }
      : { text: 'You haven’t saved that yet. Put it in a household note and I can find it next time.', source: 'Your records', actions: [link('Add a note', '/records?new=note')] };
  }
  return null;
}

const UNIT: Record<string, number> = { day: 1, week: 7, month: 30, year: 365, daily: 1, weekly: 7, monthly: 30, yearly: 365, annually: 365 };
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** "every 5,000 miles", "every 5k miles or 6 months" */
const BY_MILES = /\bevery (\d[\d,]*)( ?k| thousand)? ?(?:miles|mi)\b(?: or (?:every )?(\d+) (day|week|month|year)s?\b)?/i;
const REPEATS = /\b(?:(?:every|each|once an?) (?:(\d+|other) )?(day|week|month|year)s?|(daily|weekly|monthly|yearly|annually))\b/i;
/** Words for a day, and how many days off it is. */
const WHEN: [RegExp, (match: RegExpExecArray, today: Date) => number][] = [
  [/\b(?:today|tonight)\b/i, () => 0],
  [/\btomorrow(?: (?:morning|afternoon|evening|night))?\b/i, () => 1],
  [/\b(?:(?:on|by|for|this|next) )*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i, (m, d) => (DAYS.indexOf(m[1].toLowerCase()) - d.getDay() + 7) % 7 || 7],
  [
    new RegExp(`\\b(?:(?:on|by) )?(${MONTHS.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join('|')}) (\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'),
    (m, d) => {
      const on = new Date(d.getFullYear(), MONTHS.findIndex((name) => name.startsWith(m[1].slice(0, 3).toLowerCase())), Number(m[2]));
      if (toDateInput(on) < toDateInput(d)) on.setFullYear(on.getFullYear() + 1);
      return daysBetween(toDateInput(d), toDateInput(on));
    },
  ],
  [/\bthis week(?:end)?\b/i, (_, d) => 6 - d.getDay()],
  [/\bin (an?|\d+) (day|week|month|year)s?\b/i, (m) => (Number(m[1]) || 1) * UNIT[m[2].toLowerCase()]],
  [/\bnext (week|month|year)\b/i, (m) => UNIT[m[1].toLowerCase()]],
];

const JOB_NOUN = '(?:task|job|reminder|chore|to-?do)';
const ASKS_TO_ADD = [
  new RegExp(`^(?:add|put) (.+?) (?:to|on|in|onto) (?:my |the |our )?(?:(?:to-?do|task|job|chore|repair) )?(?:list|tasks|jobs|chores|to-?dos|reminders|calendar)$`, 'i'),
  /^(?:remind (?:me|us)|don[’']?t let me forget|help me remember|i (?:need|have) to remember)(?: again)? (?:to|about|that) (.+)$/i,
  new RegExp(`^(?:i(?: want|[’']d like| need) to )?(?:add|create|make|set(?: up)?|schedule)(?: me)?(?: (?:an?|another))?(?: (?:new|repeating|recurring|quick|repair|maintenance))* ${JOB_NOUN}(?: (?:to|for|about|called|named))? (.+)$`, 'i'),
  /^((?:schedule|book) .+)$/i,
];

/** A message as a job's name. */
export const asJobName = (text: string) => {
  const name = text.trim().replace(/[.!?]+$/, '');
  return name.slice(0, 1).toUpperCase() + name.slice(1);
};

/** "Remind me to change the filter every 3 months", "Add fix the gate to my list": the form opens filled in. */
export function addJob(question: string, now: number): Answer | null {
  // Reads the words as typed, so the job keeps its spelling and capitals.
  let text = question.trim().replace(/[.!?]+$/, '').replace(/^(?:(?:please|hey|hi|ok|okay|homie|can you|could you|will you|would you)[, ]+)+/i, '');
  if (!/^(add|put|remind|don|help me remember|i |i[’']|create|make|set|schedule|book)/i.test(text)) return null;
  const take = (found: RegExpExecArray | null) => {
    if (found) text = text.replace(found[0], ' ').replace(/\s+/g, ' ').trim();
    return found;
  };
  const distance = take(BY_MILES.exec(text));
  const miles = distance ? Number(distance[1].replace(/,/g, '')) * (distance[2] ? 1000 : 1) : undefined;
  const repeats = take(REPEATS.exec(text));
  const every = distance?.[3] ? UNIT[distance[4].toLowerCase()] * Number(distance[3]) : repeats && UNIT[(repeats[2] ?? repeats[3]).toLowerCase()] * (repeats[1] === 'other' ? 2 : Number(repeats[1]) || 1);
  let due: string | undefined;
  for (const [day, daysOff] of WHEN) {
    const found = take(day.exec(text));
    if (found) due = toDateInput(addDays(new Date(now), daysOff(found, new Date(now))));
    if (found) break;
  }
  const typed = ASKS_TO_ADD.map((asks) => asks.exec(text)?.[1]).find(Boolean)?.replace(/\s+(?:please|for me)$/i, '');
  if (!typed || new RegExp(`^(?:(?:an?|another|new|the|this) )*(?:${JOB_NOUN}|something|it|this|that)$`, 'i').test(typed)) return null;
  const name = asJobName(typed);
  const guess = inferTask(name);
  const kind = every || miles ? 'maintenance' : (guess?.kind ?? 'repair');
  const usual = !every && !miles && kind === 'maintenance' ? guess?.intervalDays : undefined;
  return {
    title: name,
    text: [(every || miles) && `${repeatText({ byMiles: miles ? { every: miles, orDays: every || undefined } : undefined, intervalDays: every || 0 })}.`, miles && !every && `That’s about ${formatInterval(typicalDays({ every: miles }))} of driving for most people.`, usual && `${formatEvery(usual)} is typical.`, due && `Due ${formatDate(due)}.`, 'It isn’t saved until you check it and tap Add.'].filter(Boolean).join(' '),
    source: 'Domora',
    actions: [{ label: 'Add this job', task: { name, kind, every: every || usual, miles, due } }],
  };
}

export const pick = (list: Phrase[], q: string, source: string, own?: Answer['own']): Answer | null => {
  const found = list.find((p) => p.test.test(q));
  if (!found) return null;
  const { test: _test, home: _home, ...answer } = found;
  return { own, ...answer, source };
};

export const dangerReply = (question: string): Answer | null => pick(DANGER, tidy(question), 'Domora guides · general guidance, not a diagnosis', 'danger');

/** Before the home's own data is searched: small talk, new jobs, saved places and using the app. */
export function commonReply(question: string, data: HomeData, now: number, car = false): Answer | null {
  const q = tidy(question);
  // "What does Homie do?" is "What do you do?"
  const toYou = q.replace(/\bhomie\b/, 'you').replace(/\bdoes you\b/, 'do you').replace(/\bis you\b/, 'are you');
  const small = pick(CHAT, q, 'Domora', 'chat') ?? pick(CHAT, toYou, 'Domora', 'chat');
  if (small) return small;
  const known = addJob(question, now) ?? howOften(q) ?? whereSaved(q, data) ?? pick(car ? APP_HELP.filter((p) => !p.home) : APP_HELP, q, 'Domora help');
  return known && { ...known, own: 'saved' };
}

/** After it: everyday home questions without a full problem guide. */
export function homeReply(question: string): Answer | null {
  return pick(HOME_HELP, tidy(question), 'Domora guides · general guidance, not a diagnosis');
}
