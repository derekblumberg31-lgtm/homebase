import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord, HomeSystem, Task } from '../../data/types';
import { LocalGuideProvider, suggestionsFor } from './provider';

const NOW = new Date('2026-10-27T19:00:00').getTime();
const ask = (question: string) => LocalGuideProvider.answer(question, emptyData(), NOW);

const LIFE_SAFETY = ['If you smell gas', 'This could be carbon monoxide', 'Fire, smoke or sparks', 'A shock, or a hot outlet or switch', 'A wire down or hanging outside', 'If someone swallowed something harmful', 'Fumes from mixed cleaners'];

describe('emergencies come first', () => {
  it.each([
    ['I smell gas', 'If you smell gas'],
    ['I smell gas, what should I do next?', 'If you smell gas'],
    ['I smell gas near the furnace, who should I call? where is my plumber', 'If you smell gas'],
    ['I think there’s a gas leak', 'If you smell gas'],
    ['The gas line is hissing', 'If you smell gas'],
    ['It smells like rotten eggs in the kitchen', 'If you smell gas'],
    ['My CO alarm is going off', 'This could be carbon monoxide'],
    ['The carbon monoxide detector won’t stop', 'This could be carbon monoxide'],
    ['The carbon monoxide alarm went off', 'This could be carbon monoxide'],
    ['Why did my carbon dioxide alarm go off?', 'This could be carbon monoxide'],
    ['The smoke alarm went off', 'Fire, smoke or sparks'],
    ['I feel dizzy and my furnace is on', 'This could be carbon monoxide'],
    ['Everyone in the house has a headache, what do I do next?', 'This could be carbon monoxide'],
    ['We feel sick and the generator is in the garage', 'This could be carbon monoxide'],
    ['I got a shock from the light switch, what do I do next?', 'A shock, or a hot outlet or switch'],
    ['The outlet is hot to the touch', 'A shock, or a hot outlet or switch'],
    ['A power line fell in my yard', 'A wire down or hanging outside'],
    ['Smoke alarm is going off and I smell burning, what do I do next?', 'Fire, smoke or sparks'],
    ['There’s a fire in the kitchen', 'Fire, smoke or sparks'],
    ['My outlet is sparking', 'Fire, smoke or sparks'],
    ['Water is pouring through the ceiling, what do I do next?', 'Water leak'],
    ['A pipe burst, what do I do next?', 'Water leak'],
    ['There’s a hissing sound near the gas meter', 'If you smell gas'],
    ['My CO detector says 80 ppm', 'This could be carbon monoxide'],
    ['I think there’s carbon monoxide in the house', 'This could be carbon monoxide'],
    ['My kids are sleepy and the furnace is running', 'This could be carbon monoxide'],
    ['There is smoke in the kitchen', 'Fire, smoke or sparks'],
    ['The outlet is smoking', 'Fire, smoke or sparks'],
    ['The house is burning', 'Fire, smoke or sparks'],
    ['There’s an electrical smell in the bedroom', 'Fire, smoke or sparks'],
    ['The outlet sparked when I plugged in a lamp', 'Fire, smoke or sparks'],
    ['I was electrocuted by the dryer', 'A shock, or a hot outlet or switch'],
    ['I get a tingle when I touch the washer', 'A shock, or a hot outlet or switch'],
    ['The plug melted', 'A shock, or a hot outlet or switch'],
    ['The outlet has black marks', 'A shock, or a hot outlet or switch'],
    ['There’s a live wire in my yard', 'A wire down or hanging outside'],
    ['My child drank drain cleaner', 'If someone swallowed something harmful'],
    ['My dog ate rat poison', 'If someone swallowed something harmful'],
    ['I mixed bleach and ammonia', 'Fumes from mixed cleaners'],
    ['The ceiling is about to collapse', 'Water leak'],
    ['My dad fell off the ladder and he is not moving', 'If someone is badly hurt'],
    ['He’s not breathing', 'If someone is badly hurt'],
    ['I’ve fallen and I can’t get up', 'If someone is badly hurt'],
    ['The garage door is stuck on my leg', 'If someone is badly hurt'],
    ['A power line is lying across my driveway', 'A wire down or hanging outside'],
    ['I got a zap from the washing machine', 'A shock, or a hot outlet or switch'],
    ['The outlet behind the couch is hot and making a buzzing sound', 'A shock, or a hot outlet or switch'],
    ['The wall is warm and there’s a smoky haze', 'Fire, smoke or sparks'],
    ['The pedal goes to the floor and the car will not slow down', 'If the brakes fail'],
    ['The water heater is banging and steam is shooting out of the top', 'Water heater overheating'],
  ])('%s', async (question, title) => {
    const answer = await ask(question);
    expect(answer.title).toBe(title);
    expect(answer.steps?.length).toBeGreaterThan(0);
  });

  it.each([
    'The fan is not moving',
    'The shed is collapsed',
    'My neighbor is not moving his car',
    'My water bill almost gave me a heart attack',
    'A shingle fell off the roof',
    'My son’s toy fell down the stairs',
    'The garage door is stuck',
    'The breaker for the hot tub trips',
    'Can my water heater keep up with a steam shower?',
    'Which tree is safe to plant under the power lines in my yard?',
  ])('no alarm for: %s', async (question) => {
    expect((await ask(question)).own).not.toBe('danger');
  });

  it('offers a 911 call on life-safety guides', async () => {
    for (const q of ['I smell gas', 'The plug melted', 'My child drank drain cleaner', 'My wife collapsed']) expect((await ask(q)).actions, q).toContainEqual({ label: 'Call 911', tel: '911' });
  });
});

describe('everyday questions stay everyday', () => {
  it.each([
    'My smoke alarm keeps chirping',
    'My smoke alarm won’t stop chirping',
    'My CO alarm is chirping',
    'When was the smoke alarm last tested?',
    'When was the gas furnace last serviced?',
    'How old is my gas water heater?',
    'Where do I keep the fire extinguisher?',
    'Does my warranty cover a flooded basement?',
    'What is due next?',
    'There’s water dripping under the sink',
    'When do the spark plugs need changing?',
    'This furnace is such a headache',
    'How do I shock my pool?',
    'I get a static shock from the carpet',
    'How do I hide the cables hanging behind my TV?',
    'How do I hide exposed wires behind my TV?',
    'My neighbor is smoking outside',
    'How do I get rid of a cigarette smoke smell?',
    'Do I need a smoke detector in every bedroom?',
    'My CO detector says low battery',
    'My water bill gave me a shock',
    'Mice got into the rat bait',
    'Should I use bleach or vinegar on mold?',
    'My dishwasher detergent pod didn’t dissolve',
  ])('%s', async (question) => {
    expect(LIFE_SAFETY).not.toContain((await ask(question)).title);
  });

  it('still lists due tasks for a plain question', async () => {
    expect((await ask('What is due next?')).source).toBe('Your tasks');
  });

  it('still explains a chirping alarm as a low battery', async () => {
    expect((await ask('My smoke alarm keeps chirping')).title).toBe('Smoke or CO alarm chirping');
  });

  it('points to 911 when no guide matches', async () => {
    expect((await ask('Tell me about wallpaper')).text).toContain('911');
  });
});

describe('a question that only names a thing gets no wrong guide', () => {
  it.each([
    'How do I move this couch without scratching the floor?',
    'How do I add insulation to doors?',
    'How do I install outlet covers for my baby?',
    'How do I build a privacy fence?',
    'How do I report a pothole?',
    'How do I shut off my doorbell?',
    'How much insulation do I need?',
    'How do I add insulation around my water heater?',
  ])('%s', async (question) => {
    expect((await ask(question)).unmatched).toBe(true);
  });

  it.each([
    ['My fridge is not cold', 'Appliance not working'],
    ['My outlet stopped working', 'Power outage'],
    ['My shower drain is slow', 'Clogged drain or toilet'],
    ['My toilet is overflowing', 'Clogged drain or toilet'],
    ['My house is cold', 'No heat'],
    ['The heater won’t turn on', 'No heat'],
    ['My heat stopped working', 'No heat'],
    ['The vents are blowing cold air', 'No heat'],
    ['The AC is not blowing cold air', 'Air conditioning not cooling'],
    ['The shower is cold', 'No hot water'],
    ['The water tank is making noise', 'No hot water'],
    ['The sink is slow', 'Clogged drain or toilet'],
    ['Something is wrong with my toilet', 'Clogged drain or toilet'],
    ['There’s a brown spot on the ceiling', 'Water leak'],
    ['The smoke alarm is not working', 'Smoke or CO alarm chirping'],
    ['How long will food keep if the power is out?', 'Power outage'],
    ['How do I turn off the gas?', 'Your gas shutoff'],
    ['Can I remove this wall between the kitchen and living room?', 'Have a licensed professional do this'],
    ['How do I add a new breaker to my electrical panel?', 'Have a licensed professional do this'],
    ['How do I move a gas line for a new stove?', 'Have a licensed professional do this'],
    ['Do I need a GFCI outlet for a hot tub?', 'Have a licensed professional do this'],
    // Each of these names something with an entry of its own.
    ['The doorbell stopped working', 'Doorbell not working'],
    ['How do I change a light bulb in a high ceiling?', 'Change a light bulb'],
    ['How do I remove a kitchen faucet?', 'Replace a faucet'],
    ['How do I clean a glass shower door?', 'Clean glass and soap scum'],
    ['How do I replace a toilet seat?', 'Toilet seat'],
    ['How do I fix a loose toilet?', 'Loose toilet, or water at its base'],
    ['How do I hang holiday lights?', 'Holiday lights'],
    ['Is it safe to use a space heater?', 'Use a space heater safely'],
    ['What temperature should my fridge be?', 'Fridge and freezer temperatures'],
    ['My ceiling fan wobbles', 'Ceiling fan trouble'],
    ['My gutters are overflowing', 'Clean or fix the gutters'],
    ['The front door won’t lock', 'Stiff, loose or old lock'],
    ['The water heater is making popping noises', 'Flush the water heater'],
    // A pilot light burns gas. It isn't a bulb, and it belongs to whatever it heats.
    ['The pilot light on my furnace went out', 'No heat'],
    ['Pilot light is out', 'No heat'],
    ['How do I light the pilot on my water heater?', 'No hot water'],
    ['The water heater isn’t heating', 'No hot water'],
    ['The stove’s pilot light is out', 'Appliance not working'],
    ['Both heaters are broken', 'No heat'],
    ['How do I change the battery in my smoke alarm?', 'Smoke or CO alarm chirping'],
    ['Replace smoke detector battery', 'Smoke or CO alarm chirping'],
    ['All the radiators are cold', 'Radiator trouble'],
    ['Lights went out in one room', 'Power outage'],
    ['The washer won’t drain', 'Appliance not working'],
    // Misspelled.
    ['My refridgerator is not cold', 'Appliance not working'],
    ['theres no hot watter', 'No hot water'],
    ['leeky faucet', 'Dripping faucet'],
  ])('%s still opens the right one', async (question, title) => {
    expect((await ask(question)).title).toBe(title);
  });
});

/** One word can mean several things, so each of these once got the answer to another question. */
describe('reads the question, not one word in it', () => {
  it.each([
    // "Next", "due" and "do" aren't always about the task list.
    ['There’s water next to the toilet', 'Loose toilet, or water at its base'],
    ['What should I do about ants?', 'Pests'],
    ['No heat due to a power outage', 'No heat'],
    ['My furnace filter is due to be changed', 'Change the HVAC filter'],
    // Nor are "when" and "last" about the service history.
    ['When it rains the basement gets wet', 'Water in the basement'],
    ['Last night the power went out', 'Power outage'],
    ['When did the power go out?', 'Power outage'],
    // Shutting off one thing isn't shutting off the house.
    ['How do I shut off my smoke alarm?', 'Smoke or CO alarm chirping'],
    ['How do I shut off the water to the toilet?', 'Turn off the water to one fixture'],
    ['How do I shut off my sprinklers?', 'Turn off the outside water'],
    ['How do I turn off the power to one room?', 'Turn off the power to one room or appliance'],
    ['My shutoff valve is stuck', 'A shutoff valve that won’t turn'],
    // "How much" isn't always what upkeep costs.
    ['How much paint do I need?', 'How much paint you need'],
    ['How much is a new water heater?', 'Planning and estimating a project'],
    // Words Domora uses for its own features.
    ['My thermostat is offline', 'Thermostat is blank or not responding'],
    ['Clear all the snow off the roof', 'Ice or heavy snow on the roof'],
    ['What permits do I need to finish a basement?', 'Do I need a permit?'],
    ['Should I replace my 20 year old furnace?', 'Repair it or replace it?'],
    ['Is my roof covered by insurance?', 'Make an insurance claim'],
  ])('%s', async (question, title) => {
    expect((await ask(question)).title).toBe(title);
  });

  it('hears the question after a hello or its own name', async () => {
    for (const hello of ['Hey Homie, ', 'homie ', 'Hi there! ', 'ok homie: ', '']) {
      expect((await ask(`${hello}what’s due this week?`)).source, hello).toBe('Your tasks');
      expect((await ask(`${hello}I smell gas`)).title, hello).toBe('If you smell gas');
    }
    expect((await ask('Hey Homie, the wallpaper is peeling')).actions?.[0].task?.name).toBe('The wallpaper is peeling');
    for (const hello of ['hey', 'Hey there Homie!', 'Homie', 'hi homie']) expect((await ask(hello)).text, hello).toContain('Hello');
    for (const q of ['What does Homie do?', 'what is Domora?', 'what is homebase', 'what can homie do']) expect((await ask(q)).title, q).toBe('What I can help with');
    for (const q of ['Is Homie an AI?', 'Who is Homie?']) expect((await ask(q)).text, q).toContain('I’m Homie');
  });

  it('turns a problem it can’t help with into a task, and a question into nothing', async () => {
    expect((await ask('the wallpaper is peeling.')).actions).toEqual([{ label: 'Add it as a task', task: { name: 'The wallpaper is peeling', kind: 'repair' } }]);
    expect((await ask('How do I cook a turkey?')).actions).toBeUndefined();
  });
});

const stamp = '2026-01-01T00:00:00.000Z';
const warranty: HomeRecord = { id: 'r1', kind: 'warranty', title: 'Dishwasher warranty', expiresAt: '2026-11-20', fileIds: [], createdAt: stamp, updatedAt: stamp };
const shutoff: HomeRecord = { id: 'r2', kind: 'note', title: 'Main water shutoff', notes: 'Basement, by the meter', fileIds: [], createdAt: stamp, updatedAt: stamp };
const overdue: Task = { id: 't1', kind: 'maintenance', name: 'Swap the HVAC filter', typeId: 'custom', location: 'Hallway', lastDoneAt: '2026-06-01', intervalDays: 90, recurring: true, status: 'open', createdAt: stamp, updatedAt: stamp };
const furnace: HomeSystem = { id: 's1', kind: 'heating', name: 'Gas furnace', installYear: 2020, warrantyExpires: '2030-03-01', createdAt: stamp, updatedAt: stamp };
const home = (over: Partial<HomeData>): HomeData => ({ ...emptyData(), ...over });

describe('the questions on the first screen', () => {
  const full = home({ tasks: [overdue], records: [warranty, shutoff] });
  const house = (data: HomeData, ai = false) => suggestionsFor(data, NOW, ai)[0].questions;

  it('are three for the house and three for the car', () => {
    expect(suggestionsFor(emptyData(), NOW)).toEqual([
      { title: 'Around the house', questions: ['There’s water leaking under the sink', 'The heat isn’t working', 'My smoke alarm keeps chirping'] },
      { title: 'Your car', questions: ['My car won’t start', 'A warning light came on', 'What do people forget to do on a car?'] },
    ]);
  });

  it('keep room for a problem when there is a lot to look up', () => {
    expect(house(full)).toEqual(['There’s water leaking under the sink', 'What’s due this week?', 'Which warranties are ending soon?']);
  });

  it('offer planning only when the AI is on and there are jobs to plan', () => {
    expect(house(full, true)).toContain('What should I do this weekend?');
    expect(house(emptyData(), true)).not.toContain('What should I do this weekend?');
  });

  it('offer a look-up only when this home has the answer saved', () => {
    expect(house(home({ records: [shutoff] }))).toContain('Where is my water shutoff?');
    expect(house(home({ records: [{ ...warranty, kind: 'insurance' }] }))).not.toContain('Which warranties are ending soon?');
    expect(house(home({ systems: [furnace] }))).toContain('Which warranties are ending soon?');
    expect(house(home({ tasks: [{ ...overdue, status: 'done' }] }))).not.toContain('What’s due this week?');
  });

  it('all have an answer', async () => {
    for (const data of [emptyData(), full, home({ records: [shutoff] })]) {
      for (const q of suggestionsFor(data, NOW).flatMap((group) => group.questions)) expect((await LocalGuideProvider.answer(q, data, NOW)).unmatched, q).toBeUndefined();
    }
  });
});

it('finds a warranty that is only saved as a date on its system', async () => {
  const answer = await LocalGuideProvider.answer('Find the warranty for my furnace', home({ systems: [furnace] }), NOW);
  expect(answer.text).toBe('Ends Mar 1, 2030.');
  expect(answer.actions).toEqual([{ label: 'Open Gas furnace', href: '/property/systems/s1' }]);
});

it('knows a system by its brand, and opens the guide for what it is', async () => {
  const data = home({ systems: [{ ...furnace, id: 's2', kind: 'water-heater', name: 'Tank', brand: 'Rheem' }] });
  expect((await LocalGuideProvider.answer('My Rheem is broken', data, NOW)).title).toBe('No hot water');
  expect((await LocalGuideProvider.answer('My Rheem is leaking', data, NOW)).title).toBe('Water leak');
});
