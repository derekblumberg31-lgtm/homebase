import { AI_ANSWERS, AI_LINE } from '../../cloud/aiAnswers';
import type { HomeData } from '../../data/store';
import { formatEvery } from '../../lib/dates';
import { shutoffLocation } from '../safety/safety';
import { commonJob } from '../tasks/infer';
import type { GuideAction } from './guides';
import type { Answer } from './provider';

/**
 * Written replies to the things people commonly type: greetings, "how do I…" about Homebase, and
 * everyday home questions. Plain pattern matching on this device; nothing is generated or sent.
 * The provider checks for danger before any of these.
 */

interface Phrase {
  /** Tested on the question after `tidy`: lowercase, no apostrophes or end punctuation. */
  test: RegExp;
  title?: string;
  text: string;
  steps?: string[];
  safety?: string;
  actions?: GuideAction[];
}

export const tidy = (question: string) =>
  question
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9/$%\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const link = (label: string, href: string): GuideAction => ({ label, href });
const reminder = (label: string, name: string): GuideAction => ({ label, task: { name, kind: 'maintenance' } });
const repair = (label: string, name: string): GuideAction => ({ label, task: { name, kind: 'repair' } });

const CAPABILITIES = [
  'Steps for leaks, no heat, power cuts, alarms, clogs and broken appliances',
  'What’s due this week or this month',
  'A warranty, manual or receipt you’ve saved',
  'When a job was last done, or how often to do it',
  'How to do something in Homebase',
];

/** Whole messages only, so "hi, the sink is leaking" still gets the leak guide. */
const CHAT: Phrase[] = [
  { test: /^(hi|hey|hello|hiya|howdy|yo|good (morning|afternoon|evening))( there| homebase| homie| again)?$/, text: 'Hello. Tell me what’s going on at home, or ask what’s due.', actions: [link('See what’s due', '/tasks')] },
  { test: /^(how are you|hows it going|how is it going|whats up|sup)( today)?$/, text: 'Ready when you are. What’s going on at home?' },
  { test: /^(ok |okay |great |perfect |awesome )?(thanks|thank you|thx|ty|cheers|much appreciated)( so much| a lot| very much| homebase| homie)?$/, text: 'You’re welcome. If you fixed something, log it so you’ll know when it was last done.', actions: [link('Log something done', '/records/service-history?log=1')] },
  { test: /^(ok|okay|k|got it|cool|great|nice|perfect|awesome|sounds good|good|understood|makes sense|yes|yeah|yep|yup|sure|no|nope|nah|no thanks)$/, text: 'Okay. Ask another question any time.' },
  { test: /^(bye|goodbye|see you|see ya|later|good night|goodnight)$/, text: 'Bye. Homebase keeps track of what’s due while you’re away.' },
  { test: /^(sorry|my bad|never ?mind|forget it|cancel|stop)$/, text: 'No problem. Ask whenever you’re ready.' },
  { test: /^(it|that|this) (worked|works|is fixed|did it|fixed it|helped)( now)?$|^(its|all) (fixed|working|good)( now)?$|^i fixed it$/, text: 'Good. Log it so your home’s history shows what was done and when.', actions: [link('Log it', '/records/service-history?log=1')] },
  { test: /^(it|that|this) (didnt|did not|doesnt|does not|isnt) (work|help|working|helping)$|^(still|its still) (broken|not working|leaking)$|^not working$/, text: 'Then it’s probably time for a professional. Add a repair task so it isn’t forgotten, and write down what you’ve already tried.', actions: [repair('Add a repair task', ''), link('Find a contractor I saved', '/records?show=contractors')] },
  { test: /^(please )?(help|help me|i need help|can you help( me)?|sos|(its |this is )?an? emergency|emergency)( please)?$/, title: 'What’s happening?', text: 'If anyone could be in danger, leave the home and call 911. Otherwise say what’s wrong in a few words, like “water under the sink” or “no hot water”.', actions: [{ label: 'Call 911', tel: '911' }, link('Shutoffs and safety', '/property/safety')] },
  { test: /^(what can (you|i) (do|ask)( you)?( here)?|what do you do|what (are you|is this)( for)?|how do(es)? (you|this|it) work|what can you help( me)? with|options|menu|commands)$/, title: 'What I can help with', text: 'Ask in your own words. For example:', steps: CAPABILITIES },
  { test: /^(who are you|who is homie|whats your name|are you (an? )?(ai|bot|robot|chatbot|human|person|real( person)?|chatgpt|claude|siri|alexa)|is this (an? )?(ai|bot|chatgpt))$/, text: AI_ANSWERS ? `I’m Homie, your Homebase helper. I look up written guides and what you’ve saved, on this device. ${AI_LINE}` : 'I’m Homie. I’m not an AI and not a person: I look up written guides and what you’ve saved, all on this device. Your questions aren’t sent anywhere.' },
  { test: /^(tell me a joke|make me laugh|say something funny)$/, text: 'Why did the homeowner bring a ladder to the hardware store? The prices were through the roof.' },
  { test: /^(i (dont|do not) know( what to (do|ask))?|not sure|where do i (start|begin)|how do i (start|begin|get started)|im new( here)?|get started)$/, title: 'A good place to start', text: 'These three are worth the most in an emergency or a repair:', steps: ['Save where your main water shutoff is.', 'Add the jobs that are easy to forget, like filters and smoke alarms.', 'Photograph one warranty or receipt you’d hate to lose.'], actions: [link('Start the Health Check', '/home/health')] },
  { test: /^(this (app )?(sucks|is (bad|useless|terrible|stupid))|youre (useless|stupid|no help)|you suck|useless)$/, text: 'Sorry that didn’t help. Try naming the thing and what it’s doing, like “dryer won’t start” or “toilet keeps running”.' },
];

const HOW = '(how (do|can|would|should) (i|you|we)|how to|where (do|can) (i|we)|can (i|you)|i want to|id like to|help me|show me how to|is there a way to)';
const how = (rest: string) => new RegExp(`(^|\\b)${HOW} .*\\b(${rest})`);

/** Using Homebase itself. */
const APP_HELP: Phrase[] = [
  { test: how('(add|create|make|set up|schedule|set) .*(task|job|reminder|chore|to ?dos?\\b)'), title: 'Add a job', text: 'Tap +, then choose Task or repair for a one-off, or Maintenance reminder for something that repeats.', actions: [link('Add a reminder', '/tasks?new=1&kind=maintenance'), link('Add a one-off task', '/tasks?new=1&kind=repair')] },
  { test: how('(mark|tick|check|cross) .*(done|complete)|(tick|check|cross) (.*(task|job|it) )?off|(complete|finish) .*(task|job)'), text: 'Tap the circle beside the job, or swipe it left. Repeating jobs start counting down again from that day. To add a date, cost or note, open the job and tap Mark done.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(snooze|postpone|delay|reschedule|push back|skip) .*(task|job|reminder|date|\\bit\\b|\\bthis\\b)|move .*(task|job|reminder|due date)'), text: 'Open the job, then tap Snooze a week or Reschedule.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(delete|remove|edit|change|rename) .*(task|job|reminder)'), text: 'Open the job from Tasks, then tap Edit at the top. Changes to a repeating job apply from its next due date.', actions: [link('Open Tasks', '/tasks')] },
  { test: how('(add|save|scan|upload|store|keep|attach|photograph) .*(receipt|invoice)'), text: 'Tap +, then Receipt. Attach a photo and save. The details can wait.', actions: [link('Add a receipt', '/records?new=receipt')] },
  { test: how('(add|save|scan|upload|store|keep|attach|register) .*(warranty|warranties)'), text: 'Add its end date and Home reminds you 60 days before it runs out.', actions: [link('Add a warranty', '/records?new=warranty')] },
  { test: how('(add|save|scan|upload|store|keep|attach) .*(manual|document|paperwork|file|photo|record|permit|insurance|policy)'), text: 'Tap +, then Record, and choose what kind it is. You can attach photos and PDFs.', actions: [link('Add a record', '/records?new=manual')] },
  { test: how('(add|save|store|keep) .*(contractor|plumber|electrician|handyman|phone number|contact)'), text: 'Save their name, trade and phone number once, and guides will show them when something breaks.', actions: [link('Save a contractor', '/records?new=contractor')] },
  { test: how('(add|save|store|keep|write) .*(note|code|password|wi ?fi)'), text: 'Tap +, then Household note.', actions: [link('Add a note', '/records?new=note')] },
  { test: how('(add|create) .*\\brooms?\\b'), text: 'Open Property and tap Add a room. Jobs and belongings can then be filed under it.', actions: [link('Open Property', '/property')] },
  { test: how('(add|save) .*(appliance|item|furniture|belonging|electronics|tool|fridge|dishwasher|washer|dryer|oven|tv)'), text: 'Add it to Home Inventory with its brand and model, so warranties and repairs can link to it.', actions: [link('Add an item', '/property/inventory?new=1')] },
  { test: how('(add|save) .*(system|furnace|water heater|boiler|roof|air condition|heat pump|hvac)'), text: 'Add it in Home Systems with the install year, and Homebase tells you when it’s getting old.', actions: [link('Open Home Systems', '/property/systems')] },
  { test: how('(add|save|copy|scan|identify) .*key'), text: 'Save each key with a photo and what it opens. Scan a key helps you work out which one you’re holding.', actions: [link('Open Keys and Locks', '/property/keys'), link('Scan a key', '/property/identify-key')] },
  { test: how('(add|invite|share with) .*(person|someone|people|family|member|wife|husband|partner|roommate|spouse|user)'), text: 'In Settings, under Household, tap Add someone. This names people in your home; it doesn’t give them their own access.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(back ?up|export)\b.*\b(data|home|homebase|everything|file|app|records|tasks)\b|^(back ?up|export|save a backup)$|how .*\bback ?up\b(?!.*(drain|toilet|sink|sewer))/, text: 'In Settings, tap Save a backup. It makes one file with everything, including photos. Keep it somewhere other than this device.', actions: [link('Open backups', '/settings#data')] },
  { test: /\b(restore|import)\b.*\b(backup|data|home|file)\b|(new|another|different|second|other) (phone|device|computer|laptop|tablet)|\b(sync|move|transfer)\b.*\b(phone|device|computer|laptop|tablet|devices)\b/, text: 'Save a backup file on the old device, then restore it on the new one from Settings. If your copy of Homebase offers sign-in, it’s at the top of Settings and does this for you.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(sign|log) ?(in|out|up)\b|\b(my|an|create|delete) account\b/, text: 'You don’t need an account. If sign-in is available, it’s at the top of Settings and keeps a copy of your home in your account.', actions: [link('Open Settings', '/settings')] },
  { test: /dark (mode|theme)|light (mode|theme)|(change|switch) .*(theme|appearance)/, text: 'Choose light, dark or match your device in Settings, under Appearance.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(notification|notifications|notify|alert me|remind me|reminders)\b/, title: 'Reminders', text: 'Homebase can only notify you while it’s open. For reminders that always arrive, add your jobs to your phone’s calendar.', actions: [link('Add jobs to my calendar', '/settings/calendar'), link('Reminder settings', '/settings#reminders')] },
  { test: /\bcalendar\b/, text: 'Tasks has a month calendar with every job on its day. You can also put your jobs in your phone’s calendar.', actions: [link('Open the calendar', '/tasks?view=calendar'), link('Use my phone’s calendar', '/settings/calendar')] },
  { test: /home ?screen|(install|download) (the |this )?(app|homebase)|app store/, text: 'Homebase installs from your browser. Settings has the steps for your device, under App.', actions: [link('Open Settings', '/settings')] },
  { test: /\b(offline|without (internet|wifi|signal))\b/, text: 'Yes. Once Homebase has loaded, your home and these guides work without a connection.' },
  { test: /\b(my data|who can see|privacy( policy)?$|privacy (of|for|settings))|\b(is|are|how) .*\b(this app|the app|homebase|data)\b.*\b(private|secure|safe)\b|(is|how) (private|secure) is (this|it)|is (this|it) (private|secure)\b/, text: 'Your home is saved on this device. If you sign in, a copy is also kept in your account. Questions you type here aren’t saved.' + (AI_ANSWERS ? ` ${AI_LINE}` : ' They aren’t sent anywhere either.'), actions: [link('Privacy policy', '/legal/privacy'), link('Your data', '/settings#data')] },
  { test: /(erase|delete|clear|wipe|reset) (everything|all|my data|all my data|the app|homebase)/, text: 'Settings has Erase everything on this device. It can’t be undone, so save a backup first.', actions: [link('Your data', '/settings#data')] },
  { test: /\b(house|home|pet|cat|dog) ?sitter\b|\b(house|home) ?sitting\b/, text: 'The house-sitter sheet puts your shutoffs, who to call and your instructions on one page to print or send.', actions: [link('Open the sheet', '/property/sitter')] },
  { test: /insurance (inventory|claim)|(list|inventory) (of|for) .*(belongings|insurance)/, text: 'The insurance inventory lists your belongings by room, with the serial numbers, values and photos you’ve saved.', actions: [link('Open the inventory', '/property/belongings')] },
  { test: /(save|budget|put aside|set aside|plan) .*(replac|new (roof|furnace|water heater))/, text: 'The replacement planner shows what’s likely to wear out next, and what to put aside each month from the costs you enter.', actions: [link('Open the planner', '/property/replacements')] },
  { test: /\b(home|house|homebase) report\b|\bprint\b|(make|create|get) a report|sell(ing)? (my|the|our) (house|home)/, text: 'The home report gathers your systems, records and service history in one document you can print or hand to a buyer.', actions: [link('Open the home report', '/property/report')] },
  // Home questions that would otherwise read as a lookup ("next month", "find a plumber").
  { test: /vacation|\bon (a |the |our |my )?holiday\b|(going|be|im) away|leaving (the )?(house|home) for/, title: 'Before you go away', text: 'Ten minutes that can prevent a flood.', steps: ['Close the main water shutoff, unless a fire sprinkler system or heating boiler needs it.', 'In winter, leave the heat at 55°F or higher.', 'Unplug what doesn’t need to stay on.', 'Lock up, pause deliveries and tell someone you trust.'], actions: [link('Where is my shutoff?', '/property/safety'), link('Sheet for a house sitter', '/property/sitter')] },
  { test: /(find|hire|choose|pick|vet) (me )?(a|an|some|good)\b.*(contractor|plumber|electrician|roofer|handyman|someone|pro\b|professional)|(contractor|plumber|electrician).*(scam|trust|rip)/, title: 'Hire someone good', text: 'A little checking up front saves a lot later.', steps: ['Ask neighbors for names, then get three written quotes.', 'Check their license and insurance with your state or city.', 'Agree the scope, price and dates in writing.', 'Keep the deposit small and don’t pay in full until the work is finished.'], actions: [link('Contractors I’ve saved', '/records?show=contractors'), link('Save a contractor', '/records?new=contractor')] },
];

/** Everyday home questions the longer problem guides don't cover. */
const HOME_HELP: Phrase[] = [
  { test: /toilet.*(run(s|ning)|wont stop|keeps (filling|going)|hiss)|running toilet/, title: 'Toilet keeps running', text: 'Usually the flapper or the float, and both are cheap to fix.', steps: ['Lift the tank lid and press the flapper down. If the water stops, the flapper is worn: take the old one to the store to match it.', 'If water is running into the overflow tube, lower the float until it stops about an inch below the top.', 'Check the chain isn’t caught or too tight.', 'To stop the water meanwhile, turn the valve behind the toilet clockwise.'], actions: [repair('Add a repair task', 'Fix the running toilet')] },
  { test: /(low|weak|no|bad|poor) (water )?pressure|water pressure/, title: 'Low water pressure', text: 'First work out whether it’s one tap or the whole house.', steps: ['One tap: unscrew the aerator or shower head and soak it in vinegar to clear mineral build-up.', 'Whole house: check the main shutoff is fully open.', 'Ask a neighbor. If theirs is low too, call your water company.', 'A sudden drop with no cause can mean a hidden leak. Check for damp spots and a meter that moves with every tap off.'], safety: 'If you suspect a hidden leak, close the main shutoff and call a plumber.', actions: [repair('Add a repair task', 'Fix the low water pressure')] },
  { test: /disposal.*(jam|stuck|hum|wont|not)|(jam|stuck|hum).*disposal/, title: 'Garbage disposal jammed', text: 'A hum with no spin means something is stuck.', steps: ['Switch it off, and turn it off at the breaker or unplug it.', 'Look inside with a flashlight and lift the object out with tongs.', 'Turn the hex socket under the unit back and forth with an Allen wrench until it moves freely.', 'Restore the power, press the red reset button underneath, and test it with cold water running.'], safety: 'Never put your hand in the disposal, even with the power off.' },
  { test: /garage door/, title: 'Garage door trouble', text: 'Check the simple things before calling anyone.', steps: ['Won’t close: clear and wipe the two small sensors near the floor, and check they point at each other.', 'Remote doesn’t work but the wall button does: replace the remote’s battery.', 'Opener is dead: check its outlet and breaker.', 'Noisy: use garage door lubricant on the hinges and rollers.'], safety: 'Don’t touch the springs or cables. They’re under high tension and can cause serious injury. If one is broken, leave the door shut and call a professional.' },
  { test: /(squeak|squeaky|creak|creaking).*(door|hinge|floor|stair)|(door|hinge|floor|stair).*(squeak|creak)/, title: 'Squeaks', text: 'Friction is the cause, and it’s a quick fix.', steps: ['Door: tap out one hinge pin at a time, wipe it, coat it with silicone lubricant and put it back.', 'Floor: work powdered graphite or talc into the gap between boards.', 'If a floor also sags or feels soft, have it looked at before covering it up.'] },
  { test: /door.*(stick|wont (close|shut|latch)|rub)/, title: 'Door sticks or won’t latch', text: 'Loose hinges are the most common cause.', steps: ['Tighten every hinge screw. If one spins, use a 3-inch screw that reaches the framing.', 'Mark where the door rubs, then sand that edge lightly and seal the bare wood.', 'If the latch misses, move the strike plate slightly.'], safety: 'Several doors sticking at once, with new wall cracks, can mean the house is moving. Ask a structural professional.' },
  { test: /(hole|dent|crack).*(wall|drywall|ceiling|plaster)|(patch|repair|fix).*(wall|drywall|plaster)/, title: 'Patch a wall', text: 'Match the method to the size.', steps: ['Nail holes: fill with spackle, let it dry, sand and paint.', 'Up to a few inches: cover with a self-adhesive mesh patch, then two or three thin coats of joint compound.', 'Bigger: cut a clean square and screw in a new piece of drywall with backing.', 'Prime before painting so the patch doesn’t show.'], safety: 'In homes built before 1978, test for lead paint before sanding. Cracks that are wide, growing or stair-stepped need a structural professional.' },
  { test: /\bmou?ld\b|mildew|musty/, title: 'Mold or a musty smell', text: 'Mold comes back until the damp stops, so find the water first.', steps: ['Fix the leak or condensation feeding it.', 'Small patches on hard surfaces: scrub with detergent and water, then dry fully.', 'Throw out soaked carpet, ceiling tile or drywall that has grown mold.', 'Run the bathroom fan for 20 minutes after showers, and keep humidity under about 50%.'], safety: 'Wear gloves, goggles and an N95 mask. For more than about 10 square feet, sewage, or anyone with breathing problems, call a professional. Never mix bleach with ammonia or other cleaners.' },
  { test: /\b(ants?|mice|mouse|rats?|roach(es)?|cockroach(es)?|termites?|spiders?|wasps?|bees?|hornets?|bed ?bugs?|pests?|bugs|rodents?|squirrels?|raccoons?)\b/, title: 'Pests', text: 'Take away food, water and the way in.', steps: ['Store food in sealed containers and clear crumbs and standing water.', 'Seal gaps around pipes, vents and doors. Mice fit through a hole the size of a dime.', 'Use bait or traps where you see activity, away from children and pets.', 'Note where and when you see them. It helps an exterminator a lot.'], safety: 'Call a professional for termites, bed bugs, or a wasp or bee nest near the house. Anyone with a sting allergy should stay well away.', actions: [repair('Add a task', 'Deal with pests')] },
  { test: /roof.*(leak|drip|missing|shingle|damage)|(leak|drip).*roof/, title: 'Roof leak', text: 'Limit the damage inside first. The roof itself can wait for dry weather.', steps: ['Move belongings and put a bucket under the drip.', 'If the ceiling is bulging, keep everyone out from under it.', 'Take photos inside and out, from the ground, for insurance.', 'Call a roofer, and ask about a temporary tarp if more rain is coming.'], safety: 'Stay off a wet or damaged roof. If water is near lights or outlets, switch that circuit off if you can reach the panel from a dry spot.', actions: [repair('Add a repair task', 'Repair the roof leak'), link('Find my insurance', '/records?show=paperwork')] },
  { test: /(light|lights|lamp|bulb).*(flicker|dim|buzz)|flicker/, title: 'Flickering lights', text: 'One light is usually simple. Several is not.', steps: ['One light: switch it off, let it cool and tighten or replace the bulb.', 'On a dimmer: check the bulb is a dimmable one.', 'Several lights, or a whole room: call an electrician.'], safety: 'Warm switches, buzzing or a burning smell mean a loose connection. Turn that circuit off and call an electrician. If you see smoke or fire, leave and call 911.', actions: [repair('Add a repair task', 'Check the flickering lights')] },
  { test: /thermostat.*(blank|dead|not|wont|batter)|batter.*thermostat/, title: 'Thermostat is blank or not responding', text: 'It’s often just the batteries.', steps: ['Replace the batteries, if it has them.', 'Check the furnace switch is on and its breaker hasn’t tripped.', 'Make sure the furnace door panel is fully shut. Many won’t run without it.', 'If it’s still blank, call an HVAC technician.'] },
  { test: /(drain|sink|dishwasher|washer|washing machine|disposal|bathroom).*(smell|stink|odor)|(smell|stink)s?.*(drain|sink|dishwasher|washer|washing machine|disposal|bathroom)|sewer smell|smells like sewage/, title: 'Smelly drain or washer', text: 'Dry traps and trapped gunk cause most of it.', steps: ['Run water for a minute in any drain you rarely use. A dry trap lets sewer gas in.', 'Sink: scrub the stopper and flush with hot water.', 'Dishwasher: clean the filter at the bottom.', 'Front-load washer: wipe the door seal, run a hot empty cycle and leave the door ajar.'], safety: 'A rotten-egg smell can be gas. If you’re not sure it’s the drain, leave and call your gas company from outside. A sewage smell that won’t go away needs a plumber.' },
  { test: /condensation|humid(ity)?|damp\b|sweating windows/, title: 'Damp and condensation', text: 'Aim for 30 to 50% humidity indoors.', steps: ['Run kitchen and bathroom fans while cooking and showering.', 'Check the dryer vents outside, not into the house.', 'Use a dehumidifier in a damp basement.', 'Outside, make sure gutters and soil carry water away from the walls.'] },
  { test: /(draft|drafty|draughty)|(lower|reduce|cut|save).*(bill|energy|electric|heating)|(energy|electric|gas|heating|power|utility) bill|save energy/, title: 'Lower your energy bills', text: 'Start with the cheap fixes.', steps: ['Seal gaps around doors and windows with weatherstripping and caulk.', 'Change the HVAC filter every one to three months.', 'Set the thermostat back at night and when you’re out.', 'Set the water heater to 120°F.', 'Ask your utility about a home energy audit. Many are free or discounted.'], actions: [reminder('Add a filter reminder', 'Replace the HVAC air filter')] },
  { test: /(change|replace|swap|install).*(hvac|furnace|air|ac) .*filter|what (size|kind).*filter/, title: 'Change the HVAC filter', text: 'It takes about five minutes.', steps: ['Turn the system off at the thermostat.', 'Slide out the old filter. Its size is printed on the frame, like 16x25x1.', 'Slide the new one in with the arrow pointing toward the furnace or air handler.', 'Turn the system back on, and write the date on the frame.'], actions: [reminder('Remind me every 3 months', 'Replace the HVAC air filter')] },
  { test: /(reset|flip|trip).*breaker|breaker.*(reset|flip)/, title: 'Reset a breaker', text: 'Reset it once. If it trips again, leave it off.', steps: ['Unplug or switch off what was running on that circuit.', 'Find the breaker sitting between On and Off.', 'Push it firmly to Off, then back to On.', 'Plug things back in one at a time to find the cause.'], safety: 'Don’t touch the panel if it’s wet, hot, buzzing or smells burnt. A breaker that trips again needs an electrician.', actions: [link('Where is my panel?', '/property/safety')] },
  { test: /(test|check).*(smoke|co|carbon monoxide) (alarm|detector)/, title: 'Test your alarms', text: 'Once a month, one minute each.', steps: ['Hold the Test button until it sounds.', 'Replace the battery if it’s weak or chirping.', 'Check the date on the back. Replace smoke alarms after 10 years, and CO alarms when their label says.', 'You want one on every level and near where people sleep.'], actions: [reminder('Add a monthly reminder', 'Test smoke alarms')] },
  { test: /(hang|mount).*(picture|tv|shelf|shelves|mirror|art|television)|find (a )?stud/, title: 'Hang something heavy', text: 'Find the stud first.', steps: ['Use a stud finder. Studs are usually 16 inches apart.', 'Screw heavy things, like a TV or loaded shelf, into studs.', 'For lighter things between studs, use anchors rated above the weight.', 'Mark with a level before you drill.'], safety: 'Don’t drill straight above or below outlets and switches, where wires often run.' },
  { test: /\b(storm|hurricane|tornado|blizzard|power cut)\b|severe weather/, title: 'Get ready for a storm', text: 'Follow official alerts first. If you’re told to leave, go.', steps: ['Bring in or tie down anything the wind could throw.', 'Charge phones, and set out flashlights, water and medication.', 'Clear gutters and drains, and test the sump pump.', 'Photograph each room for insurance.', 'Know where your water and power shutoffs are.'], safety: 'Never run a generator or grill indoors, in a garage or near windows. Carbon monoxide kills.', actions: [link('Shutoffs and safety', '/property/safety')] },
  { test: /winteri[sz]e|(ready|prepare|prep) for (the )?(winter|cold)|winter checklist/, title: 'Get ready for winter', text: 'Do these before the first hard freeze.', steps: ['Disconnect garden hoses and drain outdoor taps.', 'Have the heating serviced and change the filter.', 'Insulate pipes in unheated spaces.', 'Clean the gutters once the leaves are down.', 'Seal drafts, and test smoke and CO alarms.'], actions: [link('This season’s jobs', '/home/season')] },
  { test: /(just|we|i) (moved|bought)|new (house|home|homeowner)|first (house|home)|moving in/, title: 'New to this home?', text: 'Do these in the first week or two.', steps: ['Find the water, power and gas shutoffs and save where they are.', 'Change or rekey the locks.', 'Test every smoke and CO alarm.', 'Change the HVAC filter.', 'Photograph the labels on your furnace, water heater and appliances.', 'Save your inspection report and closing papers in Records.'], actions: [link('Start the Health Check', '/home/health')] },
  { test: /\bpermits?\b/, title: 'Do I need a permit?', text: 'Your city or county building department decides, and a quick call is free.', steps: ['Often needed: structural changes, additions, decks, new wiring or plumbing, roofs and water heaters.', 'Often not needed: painting, flooring and swapping like-for-like fixtures.', 'Keep the permit and final inspection. Buyers and insurers ask for them.'], actions: [link('Save a permit', '/records?new=permit')] },
  { test: /\b(asbestos|radon|lead (paint|pipes?))\b/, title: 'Lead, asbestos and radon', text: 'You can’t tell by looking, so test first.', steps: ['Lead paint: likely in homes built before 1978.', 'Asbestos: possible in older insulation, floor tiles and popcorn ceilings. Leave it undisturbed.', 'Radon: test with an inexpensive kit from a hardware store.'], safety: 'Don’t sand, scrape or tear out suspect material. Use a certified professional to test and remove it.' },
  {
    test: /\b(add|install|put in|replace|move|relocate|wire|run|upgrade|extend|cap)\b.*\b(outlets?(?! (cover|plate|plug))|breakers?|electrical panel|circuits?|wiring|gas (line|pipe|valve)s?)\b|\b(remove|knock (down|out)|take (down|out)|tear (down|out)|move|open up) (a|the|this|that|an|my|our) (\w+ )?walls?( (between|in|to|myself|and|that|without)\b.*)?$|load ?bearing|\b(fix|replace|repair|install)\b.*\bshingles?\b|\b(refrigerant|freon)\b/,
    title: 'Have a licensed professional do this',
    text: 'Mistakes with wiring, gas, roofs or walls that hold the house up can hurt someone.',
    steps: ['Get two or three written quotes, and check each license and insurance.', 'Ask whether the work needs a permit, and who will get it.', 'Save the quote and their details here, so you can find them later.'],
    actions: [repair('Add it as a task', ''), link('Contractors I’ve saved', '/records?show=contractors')],
  },
];

const CALL_911: GuideAction = { label: 'Call 911', tel: '911' };
const POISON_HELP: GuideAction = { label: 'Call Poison Help', tel: '1-800-222-1222' };

/** Checked right after the emergency guides, so "what do I do next?" can't turn these into a list of jobs. */
const DANGER: Phrase[] = [
  // A wire outside comes before a hot outlet: "live wire in my yard" is about the wire.
  {
    test: /\b(power|electric(al)?|utility) ?(lines?|wires?|cables?)\b.*\b(down|fell|fallen|hanging|sagging|on the ground)\b|downed (power ?|electrical )?(lines?|wires?|cables?)|\b(wires?|cables?)\b(?! (fence|mesh|shel|rack)).*\b(down|fell|fallen|hanging)\b.*\b(outside|yard|driveway|street|road|pole|storm|sidewalk)\b|\b(outside|yard|driveway|street|storm|tree)\b.*\b(wires?|cables?)\b.*\b(down|fell|fallen|hanging)\b|\blive wires?\b.*\b(yard|outside|street|road|driveway|sidewalk|lawn|ground|tree)\b/,
    title: 'A wire down or hanging outside',
    text: 'Treat every wire as live.',
    steps: ['Stay at least 35 feet away, and keep people and pets away too.', 'Don’t touch anything the wire is touching, like a fence, a tree or a car.', 'Call 911, then your power company.'],
    safety: 'If it’s touching a car you’re in, stay inside and call 911.',
    actions: [CALL_911],
  },
  {
    test: /^(?!.*\bbill\b).*(electric(al)? shock|\b(got|get|gets|getting|gave me|gives me|giving me|felt) (a |an |small |little |slight |mild |electric )*shock(ed|s)?\b|shock(ed|s) me)|\belectrocut|\bzapp(ed|ing)\b|\btingl\w*\b.*\btouch|\btouch\w*\b.*\btingl|\b(outlet|light switch|plug|socket|extension cord|power strip|breaker|(breaker|fuse) box|electrical panel)s? (is|are|feels?|gets?|getting|keeps getting|looks?) (\w+ )?(hot|warm|burnt|scorched|melted|melting|buzzing|humming|crackling)\b|\b(outlet|switch|plug|socket|cord|power strip)s? (\w+ )?(melted|melting|scorched)\b|\b(outlet|switch|plug|socket)s?\b.*\b(black|burn|scorch) marks?\b|\b(black|burn|scorch) marks?\b.*\b(outlet|switch|plug|socket)s?\b|^(?!.*\bhid(e|ing)\b).*\b(live|exposed|bare) wir(es?|ing)\b/,
    title: 'A shock, or a hot outlet or switch',
    text: 'That can be a loose wire, which can start a fire. Stop using it now.',
    steps: ['Don’t touch it again, and keep children and pets away.', 'Switch off its breaker, if the panel is dry and you can reach it safely.', 'Leave it off until a licensed electrician has checked it.'],
    safety: 'If someone was badly shocked, or you see smoke or sparks, call 911. Don’t touch a person who is still in contact with electricity.',
    actions: [CALL_911, repair('Add a repair task', 'Electrician: check the outlet or switch')],
  },
  {
    test: /^(?!.*\b(mice|mouse|rats?|roach(es)?|ants?|squirrels?) (\w+ )?(ate|eat|eating|chewed|drank|got into)\b).*\b(drank|drunk|swallow(ed|ing)?|ate|eaten|ingested|licked|got into)\b.*\b(bleach|cleaners?|drano|detergent|pods?|antifreeze|paint|thinner|poison|pesticide|insecticide|bait|weed ?killer|batter(y|ies)|magnets?|mothballs?|ammonia|chemicals?|glue|gasoline|kerosene|lighter fluid|fertilizer|pills?|medicine)\b/,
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

const MAINTENANCE_SOURCE = 'Homebase guides · typical schedule, check your manual';

/** "How often should I…": from the same schedules the task form suggests. */
function howOften(q: string): Answer | null {
  if (!/how (often|frequently)|when should i (change|clean|flush|test|service|check|replace .*(filter|batter))/.test(q)) return null;
  const job = commonJob(q);
  if (!job) return null;
  return {
    title: job.name,
    text: `${formatEvery(job.intervalDays)} is typical.${job.notes ? ` ${job.notes}` : ''}`,
    source: MAINTENANCE_SOURCE,
    actions: [{ label: 'Add a reminder', task: { name: job.name ?? 'Maintenance', kind: 'maintenance' } }],
  };
}

/** "Where's my water shutoff?" and "What's the Wi-Fi password?", from what was saved. */
function whereSaved(q: string, data: HomeData): Answer | null {
  const main = /shut ?off|(electrical|breaker|fuse) (panel|box)|main valve/.test(q) && /where|find|locat|turn off|my/.test(q) && !/\b(add|install|replace|upgrade|wire|move|cover|paint)\b/.test(q);
  if (main || /turn(ing)? off (the |my )?(gas|water|power|electricity)( main| supply)?( to (the|my) (house|home))?$/.test(q)) {
    const [id, name] = /gas/.test(q) ? (['gas-shutoff', 'gas shutoff'] as const) : /panel|breaker|fuse|electric|power/.test(q) ? (['electrical-panel', 'electrical panel'] as const) : (['water-shutoff', 'main water shutoff'] as const);
    const where = shutoffLocation(data, id);
    return {
      title: `Your ${name}`,
      text: where ? `You saved: ${where}` : `You haven’t saved where your ${name} is yet.${id === 'water-shutoff' ? ' Look near the water meter, where the pipe enters the house, or in the basement, garage or crawl space.' : id === 'electrical-panel' ? ' Look in the garage, basement, a hallway closet or on an outside wall.' : ' It’s usually on the pipe beside the gas meter.'}`,
      safety: id === 'gas-shutoff' ? 'Only touch the gas shutoff if the gas company or firefighters tell you to.' : undefined,
      source: where ? 'Your home' : 'Homebase guides',
      actions: [link(where ? 'Shutoffs and safety' : 'Save where it is', where ? '/property/safety' : '/home/health')],
    };
  }
  if (/\b(wi ?fi|internet|alarm code|gate code|door code|garage code|password)\b/.test(q) && /what|where|find|code|password/.test(q)) {
    const wanted = /wi ?fi|internet/.test(q) ? /wi.?fi|internet|router/i : /code|password|alarm|gate/i;
    const notes = data.records.filter((r) => r.kind === 'note' && wanted.test(`${r.title} ${r.notes ?? ''}`));
    // The note is linked, not shown: codes shouldn't sit in a chat on screen.
    return notes.length
      ? { text: 'You have a note that mentions it:', source: 'Your records', actions: notes.slice(0, 2).map((r) => link(`Open ${r.title}`, `/records/${r.id}`)) }
      : { text: 'You haven’t saved that yet. Put it in a household note and I can find it next time.', source: 'Your records', actions: [link('Add a note', '/records?new=note')] };
  }
  return null;
}

const pick = (list: Phrase[], q: string, source: string): Answer | null => {
  const found = list.find((p) => p.test.test(q));
  if (!found) return null;
  const { test: _test, ...answer } = found;
  return { ...answer, source };
};

export const dangerReply = (question: string): Answer | null => pick(DANGER, tidy(question), 'Homebase guides · general guidance, not a diagnosis');

/** Before the home's own data is searched: small talk, using the app, and saved places. */
export function commonReply(question: string, data: HomeData): Answer | null {
  const q = tidy(question);
  return pick(CHAT, q, 'Homebase') ?? howOften(q) ?? whereSaved(q, data) ?? pick(APP_HELP, q, 'Homebase help');
}

/** After it: everyday home questions without a full problem guide. */
export function homeReply(question: string): Answer | null {
  return pick(HOME_HELP, tidy(question), 'Homebase guides · general guidance, not a diagnosis');
}
