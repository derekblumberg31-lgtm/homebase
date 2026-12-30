import type { HomeData } from '../../data/store';
import { CAR_JOBS, noteFor, repeatOf } from '../cars/carJobs';
import { repeatText } from '../cars/miles';
import { isCar, namesCar, withoutName } from '../cars/upkeep';
import { TROUBLE } from '../tasks/infer';
import type { Guide } from './guides';
import { CALL_911, jobReminder, link, pick, project, reminder, repair, tidy, type Phrase } from './phrases';
import type { Answer } from './provider';

/**
 * What Homie knows about cars, kept apart from the house: "my tire burst" isn't a burst pipe, and "it
 * smells of gas" means something else beside a gas meter. Every pattern here is tested on tidied words
 * (lowercase, no apostrophes). Checked in December 2026 against AAA, NHTSA, CDC, USFA, the National
 * Weather Service, Operation Lifesaver, Consumer Reports, Kelley Blue Book and State Farm. Brakes, steering, fuel, airbags
 * and lifting the car are left to a shop.
 */

// ---------- Is it about a car? ----------

const VEHICLE = /\b(cars?|trucks?|suvs?|minivans?|vans?|vehicles?|automobiles?|evs?|auto (insurance|policy|shops?|repairs?|body|parts)|(my|our) pickup(?! (day|date|time|schedule)))\b/;
/** Parts that nothing else around the house has, unless it's one of the machines below. */
const PART =
  /\b(tires?|brakes?|engine|windshields?|wipers?|odometer|mileage|mpg|transmission|alternator|dipstick|glove ?box|head ?lights?|tail ?(lights?|pipes?)|turn signals?|blinkers?|catalytic converter|steering wheel|power steering|air ?bags?|seat ?belts?|key ?fobs?|jumper cables|jump ?start\w*|(warning|oil|battery) lights?|dashboard|dash lights?|under the hood|exhaust pipe|muffler|(from|in) (the |my )?exhaust(?! (fan|hood|vent))|gas (cap|pedal)|(premium|regular) (gas|fuel)|octane|(out of|low on) (gas|fuel)|road ?trips?|mechanics?|roadside|towed|towing|(for|need) a tow|tow truck|steering|horn|sun ?roof|moon ?roof|bumpers?|licen[sc]e plates?|fender bender|rear ?ended|vin|blowout|trunk|temp(erature)? gauge|fuel gauge|tpms|(abs|epc|srs|traction( control)?|stability) (warning )?lights?|gasoline|gas can|flooded (road|street|highway)|level 2 charg\w*|oil (stains?|spots?))\b|\boil on (the |my |our )?(driveway|concrete|garage floor)\b|\b(check|top (up|off)|add) (the |my |our )?oil\b(?! (tank|burner))|^((my|the|a) )?(dead battery|battery (is |just |has )?(dead|died))\b|\b(in|had|after) an? (accident|crash|wreck)\b|\b(i|we) (just )?crashed\b|\b(hit|ran over|swerved|(backed|ran|slid) into)\b.*\b(deer|pole|pot ?hole|curb|guard ?rail|mailbox|car)\b|\bdriv(e|ing) (through|into)\b.*\b(water|flood\w*)\b|\bspill\w* (\w+ )?(gas|fuel)\b|\bwhen(ever)? i (drive|brake|accelerate|speed up|turn( left| right| the wheel)?$)/;
/** Honda and Mitsubishi make mowers and air conditioners too, but "my Honda mower" is caught below. */
const MAKE = /\b(my|our|the) (acura|audi|bmw|buick|cadillac|chevy|chevrolet|chrysler|dodge|ford|gmc|honda|hyundai|infiniti|jeep|kia|lexus|mazda|mercedes|nissan|subaru|tesla|toyota|volkswagen|volvo|vw)\b/;
const OTHER_MACHINE =
  /\b(mowers?|snow ?(blowers?|throwers?)|generators?|grills?|propane|chain ?saws?|trimmers?|tillers?|leaf blowers?|boats?|jet ?skis?|bikes?|bicycles?|wheelbarrows?|strollers?|tractors?|golf carts?|swings?|fire engine|furnace|boiler|(water|space) heaters?|heat pump|fridge|refrigerator|freezer|dishwasher|washer(?! fluid)|dryer|oven|stove|microwave|(smoke|co) alarms?|detectors?|tree|stump|thermostat|router|sump)\b/;
/** The house's problem, even with a car in it. */
const HOUSE_FIRST =
  /\bcar ?ports?\b|\bgarage (doors?|roof|ceiling|walls?|outlets?)\b|\b(ceiling|gutters?|water heater|toilet|faucet|power ?lines?)\b|\b(tree|branch|limb)\b.*\b(fell|fallen)\b|\b(fell|fallen)\b.*\b(tree|branch|limb)\b/;

export function isCarQuestion(question: string, data: HomeData): boolean {
  const q = tidy(question);
  if (HOUSE_FIRST.test(q)) return false;
  if (VEHICLE.test(q) || ON_TRACKS.test(q)) return true;
  return !OTHER_MACHINE.test(q) && (PART.test(q) || MAKE.test(q) || CAR_JOBS.some((job) => job.said.test(q)) || data.items.some((item) => isCar(item) && namesCar(question, item)));
}

/** "Someone hit my CR-V" as "someone hit my car", so the patterns below only have to know a car. */
export const asCar = (question: string, data: HomeData): string =>
  data.items
    .filter(isCar)
    .filter((car) => namesCar(question, car))
    .reduce((text, car) => withoutName(text, car, 'car'), question)
    .replace(new RegExp(MAKE.source, 'gi'), '$1 car');

// ---------- Problems ----------

/** Not a child lock, a baby seat or dog hair. */
const SOMEONE =
  '(?:baby|babies|infant|newborn|toddler|kids?|child|children|son|daughter|grandson|granddaughter|niece|nephew|dogs?|puppy|cats?|pets?)\\b(?! (?:(?:safety |car )?(?:locks?|seats?|gates?)|carrier|crate|hair|fur|smell|pee|urine|vomit)\\b)';
const GAS = '(?:gas|gasoline|fuel|diesel)';
const EXHAUST = '(?:exhaust|tail ?pipe|muffler)';
const BRAKES_FAILED =
  '(?:fail\\w*(?! (?:the |my |its |a |state )*inspection)|gave out|went out|sink(?:s|ing)|(?:(?:goes|went|going|drops|dropped) )?to the floor|(?:dont|doesnt|wont|not|arent|isnt|stopped) work\\w*|wont stop|quit)';

const BUSY_ROAD =
  '(?:highway|freeway|interstate|expressway|turnpike|intersection|bridge|tunnel|shoulder|in (?:the |a |my )?(?:lane|traffic)|(?:middle|side) of (?:the |a )?(?:road|street|highway))';
const STOPPED =
  '(?:stall\\w*|br(?:oke|oken|eaks?|eaking) down|breakdown|died|dies|dead|quits?|stranded|stuck|stopped|(?:cuts?|cutting) out|shuts? (?:off|down)|wont (?:start|move|go)|(?:ran|run|running) out|out of gas)';
const FLAT = '(?:flat|puncture\\w*|chang\\w+ (?:a |the |my )?tire)';
const A_CAR = '(?:cars?|trucks?|vans?|suvs?|vehicles?|trailer|rv)';
/** A train's tracks. The ones a car seat, a window or a van door slides on are only "the tracks". */
const ON_TRACKS = new RegExp(
  `^(?!.*\\b(?:toys?|model)\\b)(?:(?=.*\\b(?:${STOPPED}|${FLAT}|crash\\w*)\\b).*\\b(?:(?:train|railroad|railway|rail) (?:tracks?|crossing)|level crossing)\\b|(?=.*\\b${A_CAR}\\b)(?!.*\\b(?:seats?|windows?|doors?|covers?|sunroof)\\b).*\\bon (?:the )?(?:\\w+ )?tracks\\b|(?=.*\\b(?:${A_CAR}|stuck|stall\\w*)\\b).*\\btrains? (?:is )?coming\\b)`,
);

/** The first one that matches answers: danger first, then the narrower problem before the broader one. */
export const CAR_GUIDES: Guide[] = [
  {
    id: 'car-on-tracks',
    title: 'A car on train tracks',
    keywords: [],
    urgentWhen: ON_TRACKS,
    summary: 'Get everyone out now and well away from the tracks, even if you can’t see a train.',
    steps: [
      'If a train is coming, get away from the tracks at an angle toward the train. Wreckage flies the way it’s going.',
      'Call the number on the blue and white sign at the crossing, and read out the crossing number on it. The railroad can warn the trains.',
      'No sign? Call 911.',
      'Don’t go back for the car, or for anything in it.',
    ],
    safety: 'If anyone can’t get out, call 911 first.',
    actions: [CALL_911],
  },
  {
    id: 'car-locked-in',
    title: 'Someone locked in the car',
    keywords: [],
    // "My son locked the keys in the car" is only a lockout, and "can I leave my dog in the car?" has its own answer.
    urgentWhen: new RegExp(
      `^(?!(?:can|could|is it|how long|when|should)\\b.*\\b(?:leave|leaving|left|stay)\\b)(?!.*\\b${SOMEONE} (?:has |had |just |accidentally )*(?:locked|left) (?:the |my |our |his |her |their )?(?:car |truck )?keys?\\b(?!.*\\b(?:with|and) (?:the |my |our )?${SOMEONE}))(?=.*\\b${SOMEONE}).*\\b(?:locked(?! out)|trapped|alone|unattended|overheat\\w*|hot (?:car|truck|van|suv)|stuck in(?:side)? (?:the |my |our |a )?(?:\\w+ )?(?:car|truck|van|suv|vehicle|trunk)|cant (?:open|get (?:\\w+ ){0,3}out)|wont open)\\b`,
    ),
    summary: 'Call 911 now, and stay with them. A closed car heats up fast, even on a mild day.',
    steps: [
      'Try every door and the trunk. If one opens, get them out.',
      'If they look ill, won’t wake or aren’t moving, don’t wait. Break the window farthest from them.',
      'Get them somewhere cool, and cool them down with water. Don’t use an ice bath.',
      'Keep 911 on the line and do what they tell you.',
    ],
    safety: 'Hot, red skin, throwing up or acting confused can mean heatstroke.',
    actions: [CALL_911],
  },
  {
    id: 'car-exhaust',
    title: 'Smoke from the exhaust',
    keywords: [],
    // Before fire: thin white smoke from the tailpipe on a cold morning is nothing.
    urgentWhen: new RegExp(
      `^(?!.*\\b(?:fire|flames?|hood|dash\\w*|vents?|inside|into|cabin|interior|brakes?|wheels?|garage|headache|dizzy)\\b).*(?:\\bsmok\\w*\\b.*\\b${EXHAUST}\\b|\\b${EXHAUST}\\b.*\\bsmok\\w*\\b|\\bblue smoke\\b|\\bblow(?:s|ing)? (?:\\w+ )?smoke\\b|\\bsmok\\w*\\b.*\\bwhen (?:i|it) (?:start|accelerat|speed)\\w*)`,
    ),
    summary: 'The color says what’s burning. If it’s coming from under the hood instead, pull over, get everyone out and call 911.',
    questions: [
      {
        id: 'color',
        text: 'What does it look like?',
        options: [
          { label: 'Thin and white, then gone', reply: 'That’s water vapor on a cold start. There’s nothing to fix.', tone: 'ok' },
          { label: 'Thick and white', reply: 'Coolant may be getting into the engine, and it can overheat. Stop driving it and have it towed.', tone: 'pro' },
          { label: 'Blue or gray', reply: 'It’s probably burning oil. Check the level today, then every week, and book it in.', tone: 'pro' },
          { label: 'Black', reply: 'It’s burning too much fuel. A clogged engine air filter is one cause. Book it in.', tone: 'pro' },
        ],
      },
    ],
    steps: ['Once the engine is cold, check the coolant and the oil.', 'Look for a check-engine light.', 'Note when it smokes: starting up, speeding up or all the time. A mechanic will ask.'],
    proOnly: ['Finding where coolant or oil is getting into the engine'],
    safety: 'If the smoke is thick or the engine runs hot, don’t drive it. Have it towed.',
    trade: 'mechanic',
    repairName: 'Find out why the exhaust smokes',
  },
  {
    id: 'car-fire',
    title: 'Fire or smoke from a car',
    keywords: [],
    urgentWhen: new RegExp(
      [
        '\\b(?:on|caught|catch|catching|a|the|car|truck|vehicle|engine|electrical|started) fire\\b(?! (?:up|extinguisher|insurance|truck|engine|department|station|hydrant))',
        '\\bfire (?:in|under|from|at|inside|coming)\\b',
        '\\bflames?\\b',
        '\\bmelt(?:ing|ed)\\b.*\\b(?:wires?|wiring|plastic|fuse\\w*)\\b|\\b(?:wires?|wiring|plastic|fuse\\w*)\\b.*\\bmelt(?:ing|ed)\\b',
        // Jumper cables spark a little when they touch.
        '^(?!.*\\b(?:jump\\w*|clamps?|terminals?|connect\\w*)\\b).*\\bspark(?:s|ing)\\b(?! plugs?)',
        // Not a smoker's car, and not an engine that burns oil.
        '^(?!.*\\b(?:cigarettes?|cigars?|smokers?|(?:last|previous|old|former) owner)\\b)(?!.*\\b(?:get rid of|get the|remov\\w*|clean\\w*)\\b.*\\bsmoke (?:smell|odou?r)\\b).*(?:\\bsmok(?:e|ed|es|ing|y)\\b|\\bsmell\\w*\\b.*\\bburn\\w*|\\bburn(?:ing|t) (?:smell|rubber|plastic|electrical|wires?)\\b|\\bburning\\b(?! (?:a lot of |too much |more |through )?(?:oil|gas|fuel|coolant)\\b))',
      ].join('|'),
    ),
    summary: 'Stop, get everyone out and call 911.',
    steps: [
      'Pull over and turn the engine off.',
      'Get everyone at least 100 feet away. Leave your things.',
      'Call 911. Leave the hood shut: opening it feeds a fire.',
      'In a garage, get everyone out of the home too.',
      'Only a burning smell, with no smoke? Stop, and don’t drive it again until it’s been checked.',
    ],
    safety: 'White steam with a sweet smell is usually an overheated engine. Leave the hood shut and let it cool.',
    actions: [CALL_911],
  },
  {
    id: 'car-fuel',
    title: 'If you smell gasoline',
    keywords: [],
    // At a gas meter or a stove it's natural gas, and the house guide answers.
    urgentWhen: new RegExp(
      `^(?!.*\\b(?:house|home|kitchen|basement|laundry|meter|stove|oven|range|furnace|boiler|(?:water|space|gas) heater|dryer|fireplace|gas (?:line|pipe|main|company|mileage))\\b).*(?:\\bsmell\\w*\\b.*\\b${GAS}\\b|\\brotten eggs?\\b|\\b${GAS}\\b.*\\b(?:smell\\w*|leak\\w*|drip\\w*|spill\\w*|pouring|puddle|fumes?)\\b|\\b(?:leak\\w*|drip\\w*|spill\\w*(?: \\w+)?|puddle of|losing) ${GAS}\\b)`,
    ),
    summary: 'Don’t start the car, and keep anything that could spark away from it.',
    steps: [
      'If you’re driving, pull over somewhere safe, turn the engine off and get everyone well away.',
      'In a garage, get everyone out of the home too. Don’t touch a light switch or the door opener.',
      'If fuel is dripping or the smell is strong, call 911 from outside.',
      'Only just filled up? Check the gas cap is tight.',
      'If the smell stays, don’t drive it. Have it towed and fixed.',
    ],
    safety: 'Rotten eggs indoors can be natural gas: leave, and call the gas company or 911 from outside. Behind a car, it’s usually the catalytic converter, so have that checked.',
    actions: [CALL_911],
  },
  {
    id: 'car-garage',
    title: 'A car running in the garage',
    keywords: [],
    urgentWhen: new RegExp(
      `\\b(?:running|idling|idle|run|warm(?:ing|ed)?(?: \\w+){0,3} up|(?:left|leave) (?:it |(?:the|my|our) (?:car|truck|van|suv|engine) )?on)\\b.*\\bgarage\\b(?! door)|\\bgarage\\b(?! door).*\\b(?:running|idling|idle|warm(?:ing|ed)?(?: \\w+){0,3} up|${EXHAUST}|fumes)\\b|\\b(?:${EXHAUST}|fumes)\\b.*\\b(?:in|inside|into) (?:the |my |our )?(?:car|cabin|truck|van|suv|vehicle|house|home|garage|here)\\b|\\bcarbon monoxide\\b`,
    ),
    summary: 'Never run a car in a garage, even with the door open. The exhaust has carbon monoxide in it, and you can’t see or smell that.',
    steps: [
      'If one is running now, get everyone out of the home, pets too. Turn it off only if you can reach it on your way out.',
      'If anyone feels dizzy, sick or has a headache, or an alarm sounds, call 911 from outside and stay out.',
      'If everyone feels fine, air out the garage and the home before anyone goes back in.',
      'Exhaust smell inside the car? Open the windows, stop somewhere safe and get out. Have it checked before you drive it again.',
      'Next time, back it out onto the driveway before you warm it up.',
    ],
    safety: 'Headache, dizziness and nausea can be signs of carbon monoxide poisoning. Tell the 911 operator if anyone has them.',
    actions: [CALL_911],
  },
  {
    id: 'car-brakes-fail',
    title: 'If the brakes fail',
    keywords: [],
    // The parking brake on its own isn't an emergency.
    urgentWhen: new RegExp(
      `(?:^|\\b(?!(?:parking|emergency|hand|e) )[a-z0-9]+ )brakes?(?: pedal)?(?! ?(?:lights?|fluid))(?: \\w+){0,3} ${BRAKES_FAILED}\\b|\\b(?:no|lost(?: my| the| our)?|failed) brakes\\b|\\b(?:car|truck|van|suv|it) (?:wont|will not|cant|cannot) (?:stop|slow down)$|^(?!.*\\b(?:clutch|gas|accelerator)\\b).*\\bpedal\\b.*\\bto the floor\\b`,
    ),
    summary: 'Don’t drive it again until a shop has fixed it.',
    steps: [
      'Moving right now? Take your foot off the gas and shift to a lower gear.',
      'Pump the brake pedal fast and hard. If the car has anti-lock brakes, press hard and keep pressing.',
      'Ease the parking brake on a little at a time. All at once can make the car skid.',
      'Put the hazard lights on, use the horn, and steer for somewhere open.',
      'Once you’ve stopped, don’t drive on. Have it towed.',
    ],
    safety: 'If anyone is hurt, or the car is stuck in traffic, call 911.',
    actions: [CALL_911],
  },
  {
    id: 'car-crash',
    title: 'After a crash',
    keywords: [],
    // Not a frozen screen, a puppy's accident, or a car that hit a gas meter: there the gas comes first.
    urgentWhen:
      /^(?!.*\b(?:screen|radio|display|app|carplay|android auto|bluetooth|software)(?: (?:just|keeps?|has|had|always|suddenly|randomly))* crash)(?!.*\b(?:dog|puppy|cat|pet|toddler|baby)(?: \w+){0,2} (?:had|has|have) (?:an )?accidents?\b)(?!.*\bsmell\w*\b.*\bgas\b)(?!.*\bcrash test\b).*(?:\b(?:crash(?:ed)?|wrecked|collision|fender ?bender|rear ?ended|t ?boned|sideswiped|hit and run)\b|\b(?:in|had|a|the|car) (?:\w+ )?wreck\b|\b(?:car|auto|truck|traffic) accident\b|\b(?:in|into|had|after) (?:a|an|my|the|another) (?:\w+ )?accident\b|\bhit (?:someone|somebody)\b|\bhit (?:a|an|my|the|our|another|someones|some)(?: \w+)? (?:cars?|truck|van|suv|deer|pole|tree|wall|fence|mailbox|house|garage|person|pedestrian|cyclist|biker?|bike|dog|cat)\b|\b(?:backed|ran|slid) into (?:a|an|my|the|another|someones)(?: \w+)? (?:cars?|truck|van|suv|deer|pole|tree|wall|fence|mailbox|person|pedestrian|cyclist)\b)/,
    summary: 'Check that everyone is all right first. The rest can wait.',
    emergency: 'Someone is hurt, you see smoke or smell fuel, or you’re stuck in traffic: call 911. If there’s smoke or fuel, get everyone out and well away.',
    now: ['If no one is hurt and the car still moves, pull out of the traffic and put the hazard lights on.', 'If it won’t move, stay in it with your seat belt on, unless there’s smoke or fuel.'],
    questions: [
      {
        id: 'hurt',
        text: 'Is anyone hurt?',
        options: [
          { label: 'Yes, or not sure', reply: 'Call 911 now. Don’t move them unless they’re in danger where they are.', tone: 'emergency' },
          { label: 'No', reply: 'Good. Call the police next. If they don’t come to a small crash, ask how to report it.', tone: 'ok' },
        ],
      },
    ],
    stepsTitle: 'Once everyone is safe',
    steps: [
      'Swap names, phone numbers, plates and insurance with the other driver. Don’t discuss whose fault it was.',
      'Photograph the damage, the plates and the road.',
      'Write down the police report number.',
      'Call your insurance the same day.',
    ],
    safety: 'If a car hit a house, keep everyone out of that part until it’s been checked.',
    trade: 'mechanic',
    repairName: 'Get the car repaired',
    damage: true,
    followUpDays: 3,
    followUpName: 'Follow up on the car insurance claim',
  },
  {
    id: 'car-flood',
    title: 'A car in flood water',
    keywords: [],
    urgentWhen:
      /^(?!.*\bflood(?:ed)? (?:the |my )?(?:engine|lights?)\b)(?!.*\bwhen(?:ever)? it rains\b).*(?:\bflood(?:s|ed|ing|water)?\b|\b(?:deep|high|rising|standing) water\b|\bunder ?water\b|\bsubmerged\b|\b(?:water|lake|river|pond|canal)\b.*\bsink(?:s|ing)\b|\bsink(?:s|ing)\b.*\b(?:water|lake|river|pond|canal)\b|\b(?:car|truck|van|suv|vehicle) (?:is|was|keeps|started) sinking\b|\b(?:drove|went|fell|rolled|slid) in(?:to)? (?:the |a )?(?:water|lake|river|pond|canal|creek)\b)/,
    summary: 'Never drive into flood water, and don’t start a car that’s been in it. Water in the engine can wreck it.',
    emergency: 'The car is sinking: don’t stop to call. Seat belts off, open or break a side window, and get out through it now, children first. Then call 911.',
    questions: [
      {
        id: 'water',
        text: 'Where is the water?',
        options: [
          { label: 'On the road ahead', reply: 'Turn around. A foot of moving water can carry a car away.', tone: 'emergency' },
          { label: 'Around the car now', reply: 'Leave the car and get everyone to higher ground. If anyone can’t get out, call 911.', tone: 'emergency' },
          { label: 'It’s gone down', reply: 'Good. Leave the car off until a shop has checked it, even if it looks dry.', tone: 'pro' },
        ],
      },
    ],
    stepsTitle: 'Once the water is gone',
    steps: [
      'Photograph how high it came, inside and out.',
      'Call your insurance before you move the car. They’ll often send the tow truck.',
      'Have it towed and checked before anyone starts it.',
      'In dry weather, open the doors and take out the wet mats.',
    ],
    safety: 'A flooded hybrid or electric car can catch fire days later. Keep it well away from buildings, don’t charge it, and tell the tow company what it is.',
    trade: 'mechanic',
    repairName: 'Have the flooded car checked',
    damage: true,
  },
  {
    id: 'car-overheating',
    title: 'Car overheating',
    keywords: [],
    urgentWhen: new RegExp(
      [
        '^(?!.*\\bbrakes? (?:\\w+ )?overheat).*\\bover ?heat\\w*',
        '\\bboil(?:s|ing|ed)? over\\b|\\b(?:coolant|radiator|engine|antifreeze)\\b.*\\bboil\\w*|\\bboil\\w*\\b.*\\b(?:coolant|radiator|engine|antifreeze)\\b',
        '\\btemp(?:erature)? (?:gauge|light|needle|warning)\\b|\\btemp(?:erature)?\\b.*\\b(?:red|high|climb\\w*|ris(?:es|ing))\\b',
        '^(?!.*\\b(?:windows?|windshield|steam ?clean\\w*|steamer)\\b).*\\bsteam(?:s|ing|y)?\\b',
        // A hot day in a parked car isn't an engine running hot.
        '^(?!.*\\b(?:inside|seats?|ac|a/c|air condition\\w*|interior|steering wheel|cabin|weather|summer|sun|day)\\b).*\\b(?:engine|car|truck|van|suv|it) (?:(?:is|was|got|gets|getting|running|runs|keeps) )+(?:(?:too|very|really|so) )?hot\\b',
      ].join('|'),
    ),
    summary: 'Pull over as soon as it’s safe, and turn the engine off.',
    emergency: 'Smoke or flames: get everyone out, move at least 100 feet away and call 911.',
    now: ['Give it at least half an hour to cool before you touch anything under the hood.', 'Never open the coolant or radiator cap while it’s hot. It can spray boiling coolant.'],
    questions: [
      {
        id: 'see',
        text: 'What do you see?',
        options: [
          { label: 'Steam, or the gauge in the red', reply: 'Don’t drive on, even a short way. Call roadside help for a tow.', tone: 'emergency' },
          { label: 'It climbs in slow traffic', reply: 'Often it’s the cooling fan. Pull over before it reaches the red, and book it in this week.', tone: 'pro' },
          { label: 'It’s cooled down again', reply: 'Check the coolant. If it’s low, it’s leaking somewhere, so have it looked at.', tone: 'pro' },
        ],
      },
    ],
    steps: [
      'Can’t stop yet? Turn the AC off and the heater on full. That draws heat out of the engine.',
      'Once it’s cold, check the coolant tank. The level should be between the two marks.',
      'If it’s low, top it up with the coolant your owner’s manual names.',
      'Look for a puddle under the car.',
    ],
    proOnly: ['The water pump, thermostat, radiator and head gasket'],
    safety: 'Driving an overheated car can ruin the engine. If you’re not sure, have it towed.',
    trade: 'mechanic',
    repairName: 'Have the overheating car checked',
    followUpDays: 3,
    followUpName: 'Check the car’s coolant level',
  },
  {
    id: 'car-tire',
    title: 'Flat tire or blowout',
    urgentWhen: new RegExp(
      `\\b(?:tires?|wheels?)\\b.*\\b(?:blew|blow ?out|burst|explod\\w*|popped|came off|fell off|shredded)\\b|\\b(?:blew|blow ?out|burst|popped)\\b.*\\btires?\\b|\\bblowout\\b|\\b${FLAT}\\b.*\\b${BUSY_ROAD}\\b|\\b${BUSY_ROAD}\\b.*\\b${FLAT}\\b`,
    ),
    keywords: [
      /\btires?\b.*\b(flat|low|puncture\w*|nail|screw|hiss\w*|deflat\w*|going down|leak\w*|los(es|ing) air|hole|bulge|light)\b/,
      /\b(flat|puncture\w*|low|deflated) tires?\b|\bbulge\b.*\btires?\b/,
      /\b(change|changing|fix|patch|plug|put on|swap)\b.*\b(tire|spare)\b/,
      /\b(nail|screw) in\b|\bspare\b/,
    ],
    summary: 'Slow down gently, and stop well away from traffic.',
    now: ['If it blows while you’re moving, hold the wheel firmly with both hands. Don’t brake hard. Let the car slow down.', 'Put the hazard lights on, and stop somewhere flat.'],
    questions: [
      {
        id: 'where',
        text: 'What are you dealing with?',
        options: [
          { label: 'Flat, beside a busy road', reply: 'Don’t change it there. Call roadside help, and wait well away from the traffic.', tone: 'emergency' },
          { label: 'Flat, somewhere safe', reply: 'Fit the spare if your car has one. Your owner’s manual shows how, and where the jack goes.', tone: 'ok' },
          { label: 'Only low', reply: 'Fill it to the number on the sticker inside the driver’s door. If it’s low again in a few days, it has a slow leak.', tone: 'ok' },
          { label: 'A bulge or cut in the side', reply: 'Don’t drive on it. A tire like that can burst, and it can’t be patched.', tone: 'pro' },
        ],
      },
    ],
    steps: [
      'Look for a nail or screw. If you find one, leave it in: pulling it out lets the air go.',
      'Find the spare. Many newer cars have a can of sealant and a pump instead.',
      'Fit the spare on hard, level ground, with the parking brake on.',
      'A small spare is only for getting to a shop, usually at 50 mph or less. The limit is printed on it.',
      'Take the old tire in. A hole in the tread can often be patched.',
    ],
    proOnly: ['Repairing the tire itself', 'A bent wheel or a damaged wheel bolt'],
    safety: 'Never get under a car that’s held up by a jack.',
    trade: 'mechanic',
    repairName: 'Repair or replace the tire',
    shopping: ['Tire pressure gauge', 'Portable tire inflator'],
    followUpDays: 3,
    followUpName: 'Check the tire is holding air',
  },
  {
    id: 'car-stalled',
    title: 'Car broke down or stalled',
    // Beside traffic. In a driveway it's only a nuisance.
    urgentWhen: new RegExp(`\\b${STOPPED}\\b.*\\b${BUSY_ROAD}\\b|\\b${BUSY_ROAD}\\b.*\\b${STOPPED}\\b`),
    keywords: [
      /\bstall(s|ed|ing)?\b|\b(broke|broken|breaks|breaking|break) down\b|\bbreakdown\b|\bstranded\b|\blos(t|es|ing) power\b/,
      /\b(died|dies|cuts? out|shuts? (off|down)|quits?)\b.*\b(driving|highway|freeway|interstate|road|traffic|intersection|lane|idl\w*|when i (stop|slow)|(at|red|stop) ?(the |a )?lights?)\b|\b(while|when) (i |we )?(was |were |am |im )?driving\b.*\b(died|dies|cuts? out|shuts? (off|down)|quits?)\b/,
    ],
    summary: 'Get clear of traffic first. Then work out whether it can be driven.',
    now: [
      'Put the hazard lights on and coast to the shoulder. With the engine off, the brakes and the steering are much heavier, so push hard.',
      'Stuck in a lane? Stay in with your seat belt on, and call 911.',
      'On the shoulder, only get out on the side away from traffic, and stand well back.',
    ],
    questions: [
      {
        id: 'now',
        text: 'What does it do now?',
        options: [
          { label: 'It starts again', reply: 'Have it checked this week, before it does it again.', tone: 'pro' },
          { label: 'It only stalls when I stop', reply: 'Often it’s something small in how it idles. Book it in this week, and leave extra room at lights.', tone: 'pro' },
          { label: 'It won’t start', reply: 'If it only clicks, a jump start may do it. If not, and there’s fuel in it, have it towed.', tone: 'pro' },
          { label: 'A red light is on', reply: 'Don’t start it again. Have it towed.', tone: 'emergency' },
        ],
      },
    ],
    steps: ['Check there’s fuel in it.', 'Write down what it did just before, and any warning light. A mechanic will ask.', 'Call roadside help. It may come with your car insurance, a credit card or a newer car.'],
    proOnly: ['Finding out why it stalls'],
    safety: 'Don’t keep driving a car that stalls. It can quit in the middle of a turn.',
    trade: 'mechanic',
    repairName: 'Find out why the car stalls',
  },
  {
    id: 'car-wont-start',
    title: 'Car won’t start',
    keywords: [
      /\b(wont|doesnt|didnt|not|never|cant get it to) (start|starting|turn over|crank|fire up)\b|\bno start\b|\bhow (do i|to) start\b/,
      /\b(car|truck|van|suv|engine|vehicle|it) (wont|doesnt|didnt|is not|isnt) turn(ing)? on\b/,
      /\b(car|truck|van|suv|engine|it) (just |suddenly )?(died|dies|is dead|cut out|shut off|quit)\b/,
      /\bflooded (the |my )?engine\b|\b(dead|flat) battery\b|\bbattery (is |was |went |keeps? )?(dead|dying|died|flat|drain\w*)\b/,
      /\bjump(er|ing|ed)?( ?start\w*| cables| the| my| a| it)?\b|\bcranks?\b|\bkey wont turn\b/,
      // A click in the corners is a wheel joint, not the battery.
      /^(?!.*\bwhen (i |it |im )?(turn(s|ing)?|driv\w*|brak\w*|accelerat\w*|going)\b(?!.*\bkey\b)).*\bclick\w*\b/,
    ],
    summary: 'Most often it’s the battery, and a jump start gets you going.',
    questions: [
      {
        id: 'does',
        text: 'What happens when you try?',
        options: [
          { label: 'Nothing, or it clicks', reply: 'That’s almost always a weak battery. If the headlights are dim or dead, jump it.', tone: 'ok' },
          { label: 'It turns over but won’t catch', reply: 'Check there’s fuel in it. If there is, it needs a mechanic.', tone: 'pro' },
          { label: 'It starts, then dies', reply: 'If a key or lock symbol is flashing, try your other key. If not, have it looked at before you drive it.', tone: 'pro' },
          { label: 'The key won’t turn', reply: 'Turn the steering wheel left and right while you turn the key. It’s probably only the steering lock.', tone: 'ok' },
        ],
      },
    ],
    steps: [
      'Put it in Park and press the brake pedal. With a manual, press the clutch too.',
      'If it has a start button and the fob’s battery is weak, hold the fob against the button and press.',
      'To jump it: red to the dead battery’s +, red to the good +, black to the good −, and the last black to bare metal away from the dead battery.',
      'Start the good car, wait a few minutes, then start yours. Take the cables off in the reverse order.',
      'Drive it for at least half an hour, then have the battery tested. Most last 3 to 5 years.',
    ],
    proOnly: ['The starter, the alternator and anything in the fuel system'],
    safety: 'Never jump a battery that’s cracked, leaking or frozen. For a hybrid or electric car, do only what its manual says.',
    trade: 'mechanic',
    repairName: 'Find out why the car won’t start',
    shopping: ['Jumper cables or a jump starter'],
    followUpDays: 7,
    followUpName: 'Have the car battery tested',
  },
  {
    id: 'car-warning-light',
    title: 'A warning light came on',
    keywords: [
      /\b(warning|check|engine|oil|battery|temp\w*|coolant|tire|tpms|pressure|abs|air ?bag|brake|dash\w*|traction|epc|srs|stability|service|maintenance|red|yellow|orange|amber) (\w+ )?(lights?|symbols?|icons?|signs?|messages?)\b(?!.*\b(burnt?|bulb|broken)\b)/,
      /\bcheck engine\b|\blights?\b.*\b(on|in) (the |my )?dash\w*/,
    ],
    summary: 'Red or flashing means stop soon. Yellow means have it checked.',
    questions: [
      {
        id: 'light',
        text: 'Which light is it?',
        options: [
          { label: 'Oil, red', reply: 'Stop and turn the engine off now. Driving with low oil pressure can wreck it.', tone: 'emergency' },
          { label: 'Temperature, red', reply: 'Pull over and turn the engine off. Let it cool, and leave the coolant cap shut.', tone: 'emergency' },
          { label: 'Brakes, red', reply: 'Check the parking brake is off. If the light stays on, don’t drive it.', tone: 'emergency' },
          { label: 'Battery, red', reply: 'It isn’t charging, so the car could quit. Turn off what you don’t need and get somewhere safe, then call for help.', tone: 'pro' },
          { label: 'Engine, flashing', reply: 'The engine is misfiring. Ease off, stop soon and have it checked today.', tone: 'emergency' },
          { label: 'Engine, steady', reply: 'Tighten the gas cap. If the light is still on after a few days of driving, book it in.', tone: 'pro' },
          { label: 'Tire pressure', reply: 'A tire is low. Check all four against the sticker inside the driver’s door.', tone: 'ok' },
          { label: 'Something else', reply: 'Look the symbol up in your owner’s manual, and book it in. With the airbag light on, the airbags may not work in a crash.', tone: 'pro' },
        ],
      },
    ],
    steps: ['Take a photo of the dashboard. It saves explaining it at the shop.', 'Look the symbol up in your owner’s manual.', 'Many auto parts stores read the engine code free.'],
    safety: 'If the car also shakes, loses power or smells hot, stop and have it towed.',
    trade: 'mechanic',
    repairName: 'Find out why the warning light is on',
    followUpDays: 3,
    followUpName: 'Check the warning light is off',
  },
  {
    id: 'car-leak',
    title: 'Something’s leaking under the car',
    keywords: [/\b(leak\w*|drip\w*|pour(s|ing)|gush\w*|puddles?|spots?|(red|green|pink|orange|brown|yellow|clear|some|strange) (fluid|liquid)|fluid (on|under|everywhere)|losing (oil|coolant|antifreeze))\b/, /\b(coolant|antifreeze)\b.*\b(low|empty|disappear\w*)\b|\blow (on )?(coolant|antifreeze)\b/],
    summary: 'Leave some cardboard under it overnight. The color tells you what it is.',
    questions: [
      {
        id: 'color',
        text: 'What color is it?',
        options: [
          { label: 'Clear water', reply: 'That’s normal if the AC was on.', tone: 'ok' },
          { label: 'Green, orange or pink', reply: 'That’s coolant. Don’t drive far, because the engine can overheat. It’s poisonous and tastes sweet, so keep pets and children away.', tone: 'pro' },
          { label: 'Brown or black', reply: 'That’s engine oil. Check the level before you drive, and book it in.', tone: 'pro' },
          { label: 'Red', reply: 'That’s transmission or power steering fluid. Book it in this week.', tone: 'pro' },
          { label: 'Clear or yellow, and slippery', reply: 'It could be brake fluid. Don’t drive it. Have it towed.', tone: 'emergency' },
          { label: 'It smells of fuel', reply: 'Don’t start it. Get everyone well away, keep flames away too, and have it towed.', tone: 'emergency' },
        ],
      },
    ],
    steps: ['Note where it is: at the front, in the middle or beside a wheel.', 'With the engine cold, check the oil and the coolant.', 'Soak up what’s on the ground with cat litter.'],
    proOnly: ['Finding the leak and fixing it'],
    safety: 'If a warning light is on, or a level is below its lower mark, don’t drive it. Have it towed.',
    trade: 'mechanic',
    repairName: 'Find where the car is leaking',
    followUpDays: 3,
    followUpName: 'Check under the car for new drips',
  },
  {
    id: 'car-brakes',
    title: 'Brake trouble',
    urgentWhen: /\bbrakes?\b.*\b(?:soft|spongy|mushy|squishy|grind\w*)\b|\b(?:soft|spongy|mushy|squishy|grind\w*)\b.*\bbrakes?\b/,
    keywords: [/\bbrak(e|es|ing)\b/],
    summary: 'A squeal can wait a few days. Grinding or a soft pedal can’t.',
    questions: [
      {
        id: 'sign',
        text: 'What do you notice?',
        options: [
          { label: 'A squeal every time', reply: 'The pads are nearly worn out. Book it this week, before it starts to grind.', tone: 'pro' },
          { label: 'Grinding', reply: 'The pads are gone, and metal is rubbing on metal. Stop driving it.', tone: 'emergency' },
          { label: 'A soft or sinking pedal', reply: 'It may be losing brake fluid. Don’t drive it. Have it towed.', tone: 'emergency' },
          { label: 'Shaking or pulling', reply: 'Shaking is usually a worn rotor. Book it this week, and leave extra room to stop.', tone: 'pro' },
          { label: 'Only the first stop of the day', reply: 'That’s often just rust from a damp night. If it carries on, have it checked.', tone: 'ok' },
        ],
      },
    ],
    steps: ['Check the red brake light is off once the parking brake is down.', 'Look for wet patches beside the wheels.', 'Leave more room to stop until it’s fixed.'],
    proOnly: ['Pads, rotors, brake lines and brake fluid'],
    safety: 'If the pedal goes to the floor, or the car won’t slow down properly, stop somewhere safe and have it towed.',
    trade: 'mechanic',
    repairName: 'Have the brakes checked',
  },
  {
    id: 'car-trouble',
    title: 'Something’s wrong with the car',
    // A wheel that locks in a parked car is only its steering lock.
    urgentWhen:
      /\bsteering\b.*\b(?:hard|heavy|stiff|loose|failed|fails|went out|gave out|cut out|quit|stopped|gone)\b|\b(?:lost|no|losing) (?:power )?steering\b|\bhard to steer\b|\bsteering\b.*\block\w*\b.*\b(?:driving|highway|moving)\b|\b(?:driving|highway|moving)\b.*\bsteering\b.*\block\w*\b/,
    keywords: [
      /\b(noise\w*|noisy|sounds?|shak\w*|vibrat\w*|wobbl\w*|rattl\w*|squeal\w*|squeak\w*|whin\w*|hum\w*|clunk\w*|click\w*|knock\w*|grind\w*|pull(s|ing)|jerk\w*|slip\w*|rough|sluggish|misfir\w*|steer\w*)\b/,
      /\b(problems?|troubles?|issues?|wrong|weird|strange|funny|acting up|broke|broken|break ?down|stuck|not working|wont|doesnt|stopped|burning oil|using oil)\b/,
    ],
    summary: 'First check it’s safe to drive. Then a few details will help a mechanic find it fast.',
    questions: [
      {
        id: 'safe',
        text: 'Is any of this true?',
        options: [
          { label: 'A red or flashing light', reply: 'Stop somewhere safe and turn it off. Have it towed.', tone: 'emergency' },
          { label: 'Brakes or steering feel wrong', reply: 'Don’t drive it. Have it towed.', tone: 'emergency' },
          { label: 'Smoke, steam or a fuel smell', reply: 'Stop, turn it off and get everyone well away. If you see smoke or flames, call 911.', tone: 'emergency' },
          { label: 'None of these', reply: 'It’s probably fine to drive gently to a shop. Go soon.', tone: 'ok' },
        ],
      },
      {
        id: 'when',
        text: 'When does it happen?',
        options: [
          { label: 'At highway speed', reply: 'A shake that comes with speed is often a wheel out of balance or a damaged tire.', tone: 'pro' },
          { label: 'When I brake', reply: 'That points to the brakes. Have them checked this week.', tone: 'pro' },
          { label: 'It pulls to one side', reply: 'Check the tire pressures. If they match, it probably needs an alignment.', tone: 'pro' },
          { label: 'All the time', reply: 'If it’s a knock or a tap, check the oil now. If it’s low, don’t drive until you’ve topped it up.', tone: 'pro' },
        ],
      },
    ],
    steps: [
      'Look at the tires for low pressure, a bulge or something stuck in the tread.',
      'Look underneath for drips, or something hanging down.',
      'Record the noise on your phone. It often stops once you get to the shop.',
      'Look up your VIN at nhtsa.gov/recalls. A recall is fixed free.',
    ],
    safety: 'If it suddenly gets worse, loses power or shows a red light, stop and have it towed.',
    trade: 'mechanic',
    repairName: 'Have the car looked at',
  },
];

// ---------- Everyday questions ----------

/** The first match answers, so a narrower question comes before a broader one. */
export const CAR_HELP: Phrase[] = [
  { test: /^(the |my |our |a )?(car|truck|van|suv|minivan|vehicle)( help| questions?)?$/, title: 'What’s it doing?', text: 'Say what’s wrong in a few words, like “my car won’t start” or “squeals when I brake”. You can also ask how often something needs doing.' },
  { test: /\b(leave|leaving|stay)\b.*\b(baby|toddler|kids?|child(ren)?|dogs?|puppy|cats?|pets?)\b|\b(baby|toddler|kids?|child(ren)?|dogs?|puppy|cats?|pets?)\b.*\b(stay|wait|be left)\b/, title: 'Leaving a child or pet in the car', text: 'Don’t, even for a few minutes. A closed car heats up fast, even on a mild day with the windows cracked.', safety: 'If one is locked in now, call 911.' },
  { test: /\balarm\b|\b(horn|honk\w*)\b.*\b(stop|stuck|keeps|going off|by itself|randomly)\b/, title: 'Car alarm won’t stop', text: 'Press unlock on the fob, or start the car.', steps: ['If the buttons do nothing, unlock the driver’s door with the metal key hidden in the fob.', 'Swap the fob’s battery.', 'Keeps going off by itself? Check the hood and trunk are shut, and have the car battery tested.'] },
  { test: /\b(stolen|stole|theft|broken? into|break ?ins?\b(?! period)|vandali[sz]ed|keyed my)\b/, title: 'Car stolen or broken into', text: 'Report it to the police first. Your insurance will ask for the report number.', steps: ['If it’s gone, check it wasn’t towed.', 'Give the police the plate and the VIN.', 'Photograph the damage, and list what’s missing.', 'If a garage remote was in it, clear the opener’s codes today. Your address is on the registration.'], safety: 'If someone is still there, stay away and call 911.' },
  { test: /\bkey\b.*\b(stuck|wont come out)\b|\bstuck\b.*\bignition\b/, title: 'Key stuck in the ignition', text: 'Shift firmly into Park, then turn the steering wheel left and right while you turn the key back.', steps: ['A dead battery can hold the key in too. Jump the car and try again.', 'Don’t force it. A snapped key is much harder to get out.'] },
  { test: /\block(ed|ing)?\b.*\b(keys?|out)\b|\bkeys?\b.*\b(in|inside) (the|my|our) (\w+ )?(car|truck|trunk|van|suv)\b|\bunlock\b/, title: 'Locked out of the car', text: 'Try every door and the trunk before you call anyone.', steps: ['Check the car maker’s app. Many newer cars unlock from a phone.', 'Call roadside help. It may come with your car insurance or a credit card.', 'If not, a locksmith who does cars can open it. Agree the price first.', 'Don’t pry at the door or window.'], safety: 'If a child or pet is inside, call 911 now.' },
  { test: /\b(key(less)?|fob|remote)\b.*\b(batter\w*|dead|not work\w*|wont|doesnt|stopped|weak|detected)\b|\bbatter\w*\b.*\b(key|fob|remote)\b/, title: 'Key fob not working', text: 'It’s usually the small battery inside, and you can swap it yourself.', steps: ['Most cars with a start button still start: hold the fob against the button and press.', 'To get in, slide out the metal key hidden in the fob.', 'Open the fob, read the number on the old battery and buy the same one.', 'Hold the new one by its edges, and put it in the same way up.', 'Still nothing? Try your other fob.'], safety: 'Keep button batteries away from children. If one is swallowed, go to the emergency room now.' },
  { test: /\b(lost|copy|spare|duplicate|replace\w*|new|another|extra|cut|program\w*|make)\b.*\b(keys?|fobs?)\b|\b(keys?|fobs?)\b.*\b(lost|broke\w*|copied|made|programmed|cost)\b/, title: 'Replace a car key', text: 'A dealer can make one, and so can a locksmith who does cars.', steps: ['Have your driver’s license, the registration and the VIN ready.', 'Ask both for a price.', 'Most newer keys have a chip matched to the car. A plain copy may open the door but won’t start it.', 'Get a spare at the same time. It’s easier while you still have one that works.'], actions: [link('Open Keys and Locks', '/property/keys')] },
  { test: /\b(washer|wiper) fluid\b|\bfluid\b.*\bwindshield\b/, title: 'Windshield washer fluid', text: 'Look under the hood for the cap with a windshield on it. It isn’t the coolant.', steps: ['Pour in washer fluid until it’s nearly full.', 'In winter, use one made for freezing weather.', 'Full but not spraying? Clear the small nozzles with a pin.'] },
  { test: /\bwipers?\b/, title: 'Wipers that smear or chatter', text: 'Clean them first. If that doesn’t help, new blades will.', steps: ['Wipe each blade with a damp cloth, and clean the glass.', 'Buy the sizes in your owner’s manual. The two sides often differ.', 'Lay a towel on the glass, lift the arm, press the tab and slide the old blade off.', 'Push the new one on until it clicks.'], actions: [reminder('Remind me every year', 'Replace the wiper blades', 365)] },
  { test: /\b(windshield|glass|windows?)\b.*\b(chip\w*|crack\w*|rock|broken?|smash\w*|shatter\w*)\b|\b(chip\w*|crack\w*|broken?|rock|smash\w*|shatter\w*)\b.*\b(windshield|glass|windows?)\b/, title: 'A chip or crack in the glass', text: 'Have a small one filled soon, before it spreads.', steps: ['Cover it with clear tape to keep water and dirt out.', 'A chip no bigger than a quarter can often be filled. So can a short crack, up to about 6 inches.', 'In front of the driver, or near the edge, it usually means new glass.', 'Call your insurance first. Some policies pay for a repair in full.'], safety: 'If you can’t see clearly past it, don’t drive.', actions: [repair('Add a repair task', 'Repair the windshield')] },
  { test: /\b(fog\w*|steam\w*|condensation|mist\w*)\b.*\b(windows?|windshield|glass)\b|\b(windows?|windshield|glass)\b.*\b(fog\w*|steam\w*|condensation|mist\w*)\b/, title: 'Windows that fog up', text: 'Turn on the front defrost with the AC and some heat. The AC dries the air.', steps: ['Turn recirculation off, so it brings in outside air.', 'Clean the inside of the glass. Fog clings to grime.', 'Always damp inside? Feel the carpets for a leak.'] },
  { test: /\bhead ?lights?\b.*\b(fog\w*|cloud\w*|yellow\w*|dim|haz\w*|clean|restor\w*)\b|\b(foggy|cloud\w*|yellow\w*|haz[ey]\w*|clean|restor\w*)\b.*\bhead ?lights?\b/, title: 'Cloudy headlights', text: 'A headlight restoration kit brings back most of the light.', steps: ['Wash them, and tape off the paint around them.', 'Sand with the papers in the kit, from coarse to fine, keeping them wet.', 'Polish, then seal them, or they’ll cloud over again.'] },
  { test: /\b(head ?lights?|tail ?lights?|brake ?lights?|fog ?lights?|turn signals?|blinkers?|bulbs?)\b(?!.*\b(dash\w*|came on|is on|stays on)\b)/, title: 'A light is out on the car', text: 'It’s often a cheap bulb you can change yourself.', steps: ['Find the bulb number in your owner’s manual.', 'Switch the lights off and let the bulb cool.', 'Reach it from behind the light, twist the holder and swap it. Don’t touch the glass of a headlight bulb.', 'A blinker that clicks fast usually has a bulb out on that side.', 'If it’s a sealed LED light, get a price first.'], safety: 'Don’t drive after dark with a headlight, tail light or brake light out.', actions: [repair('Add a repair task', 'Replace the car’s light bulb')] },
  { test: /\b(what|which) (((kind|type|grade|weight|sort)( of)?|motor|engine) )*oil\b|\bhow (much|many quarts of) (motor |engine )?oil\b|\boil (type|grade|weight|capacity)\b/, title: 'Which oil it takes', text: 'The grade is on the oil filler cap under the hood, like 5W-30. Your owner’s manual has the amount too.', steps: ['Use the same grade to top it up.', 'If the manual asks for synthetic, stick with synthetic.'], actions: [link('Save it in What to buy', '/property/buy')] },
  { test: /\bwrong (kind of |type of )?(fuel|gas)\b|\b(put|puts|pumped|added|used)\b.*\bdiesel\b.*\bin(to)?\b|\b(gas|gasoline|unleaded)\b.*\bin(to)? (a |my |the |our )?(\w+ )?diesel\b/, title: 'Wrong fuel in the tank', text: 'Don’t start it. That would pull the fuel through the engine.', steps: ['Put it in neutral and push it clear of the pump.', 'Have it towed to a shop. They’ll drain and clean the tank.', 'Already driving? Stop somewhere safe and turn it off.'] },
  { test: /\b(out of|low on) (gas|fuel|diesel)\b/, title: 'Out of gas', text: 'Coast to a safe spot, put the hazard lights on and call roadside help. Many will bring you a few gallons.', steps: ['Fetching it yourself? Use a container made for gas, and set it on the ground to fill it.', 'Once it’s in the tank, the engine may take a few tries to start.'], safety: 'Stuck in a lane? Stay in with your seat belt on, and call 911.' },
  { test: /\b(what|which|best|right) ((kind|type|grade|sort) (of )?)?(gas|fuel|gasoline)\b(?! mileage)|\b(premium|regular) (gas|fuel)\b|\boctane\b/, title: 'Which gas to use', text: 'Go by the label inside the fuel door, or your owner’s manual.', steps: ['It says premium is required: use it every time.', 'It only recommends premium: regular is usually fine. Go back to premium if the engine knocks or feels weak.', 'It says regular: premium won’t do it any good.'] },
  { test: /\b(got|was|been|is|they|city|police) towed\b|\btowed (my|our|away|it)\b|\bimpound\w*\b/, title: 'Find a towed car', text: 'Call the police’s non-emergency number. They can tell you who has it.', steps: ['Ask what it costs to get back and how to pay. Storage is often charged by the day.', 'Bring your license, the registration and proof of insurance.', 'Photograph any damage before you drive it away.'] },
  { test: /^(?!.*\b(trailer|capacity|boat|camper|hitch)\b).*\b(tow(ed|ing)?|roadside)\b/, title: 'Get it towed', text: 'You may already have roadside help. Check your car insurance, your credit card, and the car maker if it’s fairly new.', steps: ['Only use a truck that you or the police called.', 'Get the price in writing first, with any storage fee and where it’s going.', 'Don’t sign a blank form.', 'Say if it’s all-wheel drive or electric. Many have to go on a flatbed.'] },
  { test: /\b(fix|repair|keep)\b.*\bor\b.*\b(buy|replace|sell|trade|new|another)\b|\bworth (fixing|repairing|keeping)\b|\b(buy|buying|get|getting)\b.*\b(used|new|another|different) (or used )?(car|truck|van|suv|vehicle)\b/, title: 'Fix it, or get another?', text: 'Compare the repair with what the car is worth, not with the price of a new one.', steps: ['Look up its value on Kelley Blue Book, with its mileage and condition.', 'Ask the shop what else is wearing out, so this isn’t the first of many.', 'Rust underneath, or a failed engine or transmission, often ends it.', 'Buying a used one? Have a mechanic look it over before you pay, and check its VIN for recalls.'] },
  { test: /\b(worth|value|trade ?in|sell|selling)\b/, title: 'What the car is worth', text: 'Look it up on Kelley Blue Book, with its mileage and condition.', steps: ['A private sale usually brings more than a trade-in, and takes more work.', 'Have its service history ready. A buyer pays more for a car that’s been looked after.'], actions: [link('Open Service history', '/records/service-history')] },
  { test: /^(?!.*\b(often|long|when|know|many|far)\b).*\b(how|can i|could i|steps|diy|myself)\b.*\b(change|changing|do (my own|an|the))\b.*\boil\b/, title: 'Change the oil yourself', text: 'It’s a good first job if you have level concrete and a pair of ramps.', steps: ['Look up the oil, the amount and the filter in your owner’s manual.', 'Drive up onto the ramps, set the parking brake and block the back wheels.', 'Once the engine is only warm, drain the old oil into a pan, put the plug back and swap the filter.', 'Add the new oil, run the engine for a minute, look for drips and check the dipstick.', 'Take the old oil to an auto parts store. Many take it free.'], safety: 'Never get under a car that’s held up by a jack.', actions: [reminder('Remind me every 6 months', 'Change the oil and filter', 180)] },
  { test: /^(?!.*\b(leak\w*|drip\w*)\b).*(\b(oil|stains?|spots?|grease)\b.*\b(driveway|concrete|pavement|garage floor)\b|\b(driveway|concrete|pavement|garage floor)\b.*\b(oil|stains?|spots?|grease)\b|\boil (stain|spot)s?\b)/, title: 'Oil on the driveway', text: 'Fresh oil lifts out. An old stain takes a few tries.', steps: ['Cover it with cat litter, leave it overnight and sweep it up.', 'Scrub what’s left with dish soap or a concrete degreaser and a stiff brush.', 'Keep the dirty water out of the storm drain.', 'Then find the leak, or it’ll be back.'] },
  { test: /^(?!.*\b(lights?|leak\w*|drip\w*|filter)\b).*(\b(burn\w*|us(es|ing)|los(es|ing)|eat\w*|check\w*|add\w*|top\w*( \w+)?( up| off)?|low|put|level|dipstick)\b.*\boil\b|\boil\b.*\b(level|low)\b|\b(no|without) oil\b|\bdipstick\b)/, title: 'Check the oil', text: 'Do it once a month, and before a long drive.', steps: ['Park on level ground, turn the engine off and wait a few minutes.', 'Pull out the dipstick, wipe it, push it all the way in and pull it out again.', 'The oil should reach between the two marks.', 'If it’s low, add half a quart of the grade in your owner’s manual, wait a minute and check again. Don’t overfill it.', 'If you keep having to add some, have it checked for a leak.'], safety: 'A red oil light means stop now, and turn the engine off.', actions: [reminder('Remind me every month', 'Check the oil level', 30)] },
  { test: /\b(hit|ran over|drove over|went over)\b.*\b(curb|pot ?hole|speed bump|debris|rock)\b|\b(curb|pot ?hole)\b.*\b(damage\w*|hit)\b/, title: 'After a curb or a pothole', text: 'Stop somewhere safe and look at that wheel and tire.', steps: ['A bulge or a cut in the side of the tire: don’t drive on it.', 'Look for a bent rim, and for drips under the car.', 'If it now pulls to one side, or the steering wheel sits crooked, have the alignment checked.', 'Photograph the hole and the damage. Some cities accept claims for it.'], actions: [repair('Add a repair task', 'Have the wheel and alignment checked')] },
  { test: /^(?!.*\b(leak\w*|los(es|ing)|flat|nail|screw|punctur\w*)\b).*(\btires?\b.*\b(pressure|psi|air|inflat\w*|pump)\b|\b(pressure|psi|air|inflat\w*|pump)\b.*\btires?\b)/, title: 'Tire pressure', text: 'Go by the sticker inside the driver’s door, not the number on the tire.', steps: ['Check them cold, before you drive.', 'Press the gauge on firmly and read it.', 'Add air, or press the pin to let some out, until it matches the sticker.', 'Do the spare too.'], actions: [reminder('Remind me every month', 'Check the tire pressure', 30)] },
  { test: /^(?!.*\b(leak\w*|flat|nail|screw|punctur\w*|hole|bulge)\b).*(\btires?\b.*\b(worn|wear\w*|bald|tread|old|replac\w*|new|last|buy|size|need|wrong|good)\b|\b(tread|new|replac\w*|bald|worn|buy|winter|snow|size) (\w+ )?tires?\b|\btread\b)/, title: 'Do I need new tires?', text: 'Put a penny in the tread with Lincoln’s head down. If you can see the top of his head, it’s time.', steps: ['Check each tire in a few places. If one side is more worn, have the alignment checked.', 'Look for cracks, cuts and bulges in the side. A bulge means replace it now.', 'The size is printed on the side, like 225/65R17.', 'Register new tires with the maker, so you hear about a recall.'], actions: [repair('Add it as a task', 'Replace the tires')] },
  { test: /\binstall\w*\b.*\bcharger\b|\b(put in|add|need|get|buy)\b.*\b(home|wall|level 2|ev|car) (\w+ )?charger\b/, title: 'Put in a home charger', text: 'That’s a job for a licensed electrician, and it usually needs a permit.', steps: ['Ask whether your panel has room for a 240-volt circuit.', 'Get two or three written quotes.', 'Ask your power company and your state about rebates.', 'If you drive less than about 40 miles a day, a regular outlet overnight may be enough.'], actions: [project('Add it as a project', 'Install a car charger')] },
  { test: /\balternator\b|\bbattery\b.*\b(charg\w*|hold\w*)\b|\bcharg\w*\b.*\bbattery\b/, title: 'The battery won’t stay charged', text: 'Either the battery is worn out, or the alternator isn’t charging it.', steps: ['Have both tested. Many auto parts stores do it free.', 'Check a light or a phone charger isn’t left on overnight.', 'Look for crust on the battery terminals. It can stop the charge getting in.'], safety: 'With the battery light on, the car can quit while you drive. Have it looked at today.', actions: [repair('Add a repair task', 'Have the battery and alternator tested')] },
  { test: /^(?!.*\bphone\b).*\bcharg(e|er|es|ing)\b/, title: 'The car won’t charge', text: 'Unplug it, wait a minute and plug it in again. That clears many faults.', steps: ['Look in the car or its app for a charging schedule or a low limit.', 'Check the breaker, and any light on the charger.', 'Try another charger. If that works, the fault is at home.', 'Charging is slower in the cold.'], safety: 'If the plug or outlet is hot, discolored or smells burnt, stop using it and switch off its breaker. Have an electrician look.', actions: [repair('Add a repair task', 'Find out why the car won’t charge')] },
  { test: /\bbatter(y|ies)\b(?!.*\b(dead|dying|died|drain\w*|jump\w*|light|wont)\b)/, title: 'Car battery', text: 'Most last 3 to 5 years. Many auto parts stores test them free.', steps: ['White or green crust on the terminals: with the engine off, scrub it with baking soda and water. Wear gloves and eye protection.', 'Buying one: match the group size on the old label.', 'Many stores fit it for you and take the old one back.'], actions: [reminder('Remind me every year', 'Have the car battery tested', 365)] },
  { test: /\brecall/, title: 'Check for a car recall', text: 'Type your VIN at nhtsa.gov/recalls. A dealer does the repair free.', steps: ['The VIN is on the driver’s side of the dashboard, by the windshield, and on your registration.', 'Check twice a year. The letter can go to an old address.'], actions: [reminder('Remind me every 6 months', 'Check the car for recalls', 180)] },
  { test: /\b(wet|water|damp|soaked|leak\w*|flood\w*)\b.*\b(carpets?|floor ?(mats?|boards?)?|inside|trunk|interior|footwell|seats?)\b|\b(carpets?|floor ?(mats?|boards?)|trunk|interior|footwell|seats?|(sun|moon) ?roof)\b.*\b(wet|water|damp|soaked|leak\w*|drip\w*|flood\w*)\b|\bwater in (the |my |our )?(car|truck|van|suv)\b|\b(wet|water|leak\w*)\b.*\brain(s|ed|ing|y)?\b/, title: 'Water inside the car', text: 'It’s usually a blocked drain, or a worn seal around a door, window or sunroof.', steps: ['Dry it out soon, or it will grow mold. Lift the mats and run a fan.', 'Clear leaves from the base of the windshield and around the sunroof.', 'Run a hose over one door at a time while someone watches inside.', 'Wet by the passenger’s feet after the AC has been on? Its drain is probably blocked, and a shop can clear it.'], safety: 'If it smells sweet, it’s coolant, not water. Have it looked at soon.', actions: [repair('Add a repair task', 'Find where water gets into the car')] },
  { test: /^(?!.*\b(smell|leak\w*|drip\w*|puddle|water|heat shield)\b).*\b(ac|a\/c|air condition\w*|heat|heater|defrost\w*|vents?|blower)\b/, title: 'The car’s AC or heat', text: 'Start with the cabin air filter. A clogged one chokes both.', steps: ['Weak air from every vent: replace the cabin filter. It’s usually behind the glovebox.', 'AC blows warm: clear leaves from the grille. After that it’s usually low on refrigerant, and that’s a job for a shop.', 'No heat: with the engine cold, check the coolant. If it’s low, have it checked for a leak.'], safety: 'No heat and a rising temperature gauge means it’s overheating. Pull over and turn it off.', actions: [repair('Add a repair task', 'Fix the car’s AC or heat')] },
  { test: /\b(pee\w*|urine|vomit\w*|threw up|accidents?|spill\w*|stains?)\b/, title: 'Clean up a spill in the car', text: 'Blot up as much as you can. Rubbing pushes it in.', steps: ['For a pet, vomit or milk, use an enzyme cleaner. It breaks down what smells.', 'Try any cleaner first where it won’t show.', 'Dry it with the doors open or a fan, so it doesn’t grow mold.'] },
  { test: /\bsmell\w*\b|\bodou?rs?\b|\bstinks?\b/, title: 'What the smell means', text: 'It can tell you a lot.', steps: ['Sweet, like syrup: coolant is leaking. Check the level, and have it looked at soon.', 'Musty when the fan is on: replace the cabin air filter.', 'Burning, or gasoline: stop, and don’t drive it until it’s been checked.', 'Food, pets or smoke: vacuum, leave baking soda on the seats overnight, then vacuum again.'] },
  { test: /\bcabin (air )?filter\b/, title: 'Change the cabin air filter', text: 'On most cars it takes ten minutes and no tools.', steps: ['Empty the glovebox and take it off its stops, so it drops right down. Your owner’s manual shows how.', 'Slide out the old filter, and note which way its arrow points.', 'Slide the new one in the same way.'], actions: [reminder('Remind me every year', 'Replace the cabin air filter', 365)] },
  { test: /\bair filter\b/, title: 'Change the engine air filter', text: 'It’s in a plastic box under the hood, with a wide hose going to the engine.', steps: ['With the engine off, undo the clips or screws and lift the lid.', 'Take the old filter out, and wipe out the box.', 'Put the new one in the same way, and close every clip.'], actions: [reminder('Remind me every year', 'Replace the engine air filter', 365)] },
  { test: /^(?!.*\b(particulate|dpf|egr)\b).*\bfilters?\b/, title: 'Which filter it takes', text: 'An auto parts store can look it up by year, make and model, in the store or online.', steps: ['There are usually three: oil, engine air and cabin air.', 'Save the part numbers in the car’s notes, so you have them next time.'], actions: [link('Open my cars', '/property/cars')] },
  { test: /\b(registration|inspection|emissions?|smog|license plates?|plates)\b/, title: 'Registration and inspection', text: 'The date it runs out is on your registration card, or a sticker on the plate or windshield.', steps: ['Renew on your state’s own motor vehicle site. Lookalike sites add a fee.', 'Some states want an inspection or an emissions test first. With the engine light on, it usually fails.', 'Have your proof of insurance handy.'], actions: [reminder('Remind me every year', 'Renew the car registration', 365)] },
  { test: /\b(insurance|claim|deductible|totaled)\b/, title: 'A claim on your car insurance', text: 'Call them the same day, before you pay for a repair.', steps: ['Have your policy number, your photos and any police report ready.', 'Ask about the deductible, towing and a rental car.', 'Hail, theft, floods and glass come under comprehensive cover, if you have it.'], actions: [link('Find my insurance', '/records?show=paperwork')] },
  { test: /\b(road ?trips?|long (drive|trip))\b|\bready for (a |the |our )?(trip|drive)\b/, title: 'Ready for a long drive', text: 'Check these a week ahead, so there’s time to fix what you find.', steps: ['Tires: the pressure, the tread and the spare.', 'Oil, coolant and washer fluid.', 'The wipers and every light.', 'The battery, if it’s more than 3 years old.', 'Pack water, a phone charger, a flashlight and jumper cables.'], actions: [repair('Add it as a task', 'Check the car before the trip')] },
  { test: /^(?!.*\b(doors?|windows?|locks?|wipers?|trunk|hood|key)\b).*(\bstuck\b.*\b(snow\w*|mud|sand|ice|slush)\b|\b(snow\w*|mud|sand|ice|slush)\b.*\b(stuck|spin\w*)\b|\b(tires?|wheels?) (are |is |keep |just )?spin\w*\b)/, title: 'Stuck in snow or mud', text: 'Clear the snow from around the tailpipe before you run the engine. If it’s blocked, carbon monoxide can fill the car.', steps: ['Dig out around the tires, and under the car if it’s resting on the snow.', 'Point the wheels straight. Put sand, grit or the floor mats against the tires that drive the car.', 'Go very gently on the gas. If the tires spin, stop, because spinning digs them in.', 'Rock it a little forward, then a little back, to build up a run.', 'Still stuck? Call roadside help. In a snowstorm, wait inside the car, where they can find you.'] },
  { test: /\b(winter\w*|cold weather|snow|ice|freez\w*|frozen)\b/, title: 'The car in winter', text: 'The cold is hardest on the battery and the tires.', steps: ['Have the battery tested if it’s more than 3 years old.', 'Check the tire pressure. It drops as it gets colder.', 'Use washer fluid made for freezing weather, and have the coolant tested.', 'Carry a scraper, a blanket, a flashlight and a small shovel.', 'Frozen door or lock: use lock de-icer, never boiling water.'], safety: 'Stuck in snow with the engine on? Keep the exhaust pipe clear, or carbon monoxide can build up inside.', actions: [reminder('Remind me every year', 'Get the car ready for winter', 365)] },
  { test: /\b(gas mileage|mpg|fuel economy|save (on )?(gas|fuel))\b/, title: 'Get better gas mileage', text: 'How you drive matters most.', steps: ['Speed up gently, and ease off on the highway.', 'Keep the tires at the pressure on the door sticker.', 'Take off an empty roof rack, and clear out the trunk.', 'Don’t leave it idling to warm up. It warms up faster on the move.', 'If it suddenly gets worse, have it checked.'] },
  { test: /^(?!.*\b(throttle|sensors?|injectors?|valves?|engine|terminals?|converter)\b).*\b((wash|clean|wax|detail|vacuum)\w*|(dog|cat|pet) hair)\b/, title: 'Wash and clean the car', text: 'Work from the top down, out of the sun.', steps: ['Rinse off the grit first, then use car soap. Dish soap strips the wax.', 'Dry it with a microfiber towel, so it doesn’t spot.', 'Where roads are salted, rinse underneath too. Salt is what rusts a car.', 'Inside, vacuum first, then wipe down. Try any cleaner where it won’t show.'], actions: [reminder('Remind me every month', 'Wash the car', 30)] },
  { test: /\b(mechanics?|repair shop|body shop|dealer(ship)?|quotes?|estimates?|overcharg\w*|rip(ped)? ?off|costs?|price|expensive|how much)\b/, title: 'Find a good shop and a fair price', text: 'A second price is the quickest way to know.', steps: ['Check for a recall and your warranty first. Either can make it free.', 'Ask for a written estimate, with parts and labor apart, before any work starts.', 'Ask to see the worn part.', 'For anything costly, get another price.', 'Ask how long the repair is guaranteed, and whether the mechanics are ASE-certified.'], actions: [link('Save a mechanic', '/records?new=contractor&vendor=Mechanic')] },
];

export const CAR_SOURCE = 'Homebase guides · typical, your owner’s manual decides';

/** Everyday car questions, then what a job is for: "do I really need to change the brake fluid?" */
export function carReply(question: string): Answer | null {
  const q = tidy(question);
  const help = pick(CAR_HELP, q, CAR_SOURCE);
  if (help) return help;
  const job = TROUBLE.test(q) || /\b(pour|gush|spray|puddle|smok|steam)\w*\b|\blow\b/.test(q) ? undefined : CAR_JOBS.find(({ said }) => said.test(q));
  if (!job) return null;
  const repeat = repeatOf(job);
  return { title: job.name, text: `${noteFor(job)} ${repeatText(repeat)} is typical.`, source: CAR_SOURCE, actions: [jobReminder(job.name, repeat)] };
}

/** The guide for a problem that isn't an emergency. */
export const carGuideFor = (question: string): Guide | undefined => {
  const q = tidy(question);
  return CAR_GUIDES.find((guide) => guide.keywords.some((word) => word instanceof RegExp && word.test(q)));
};
