import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord, Task } from '../../data/types';
import type { Car } from '../cars/upkeep';
import { CAR_GUIDES, CAR_HELP } from './carGuides';
import { LocalGuideProvider } from './provider';

const NOW = new Date('2026-12-29T12:00:00').getTime();
const car = (id: string, name: string, more: Partial<Car> = {}): Car => ({
  id, kind: 'vehicle', name, photos: [], createdAt: '', updatedAt: '',
  car: { fuel: 'gas', milesPerYear: 12_000, readings: [{ at: '2026-12-01', miles: 62_000 }] },
  ...more,
});
const home = (more: Partial<HomeData> = {}): HomeData => ({ ...emptyData(), ...more });
const ask = (question: string, data = home()) => LocalGuideProvider.answer(question, data, NOW);
const titleOf = async (question: string, data?: HomeData) => (await ask(question, data)).title;

const GUIDE_FOR: Record<string, string[]> = {
  'A car on train tracks': ['my car is stuck on the train tracks', 'my car died on the tracks and a train is coming', 'truck stalled on a railroad crossing', 'stuck on railroad tracks', 'the car won’t start, the door is jammed and a train is coming'],
  'Someone locked in the car': ['my baby is locked in the car', 'My daughter locked the keys in the car with the baby', 'my toddler is locked in the car in his child seat', 'I can’t get my dog out of the car', 'the dog is trapped in the truck'],
  'Fire or smoke from a car': ['my car is on fire', 'smoke from under the hood', 'my car smoked and now there are flames', 'my car smells like burning oil', 'exhaust smoke coming into the car', 'smoke is coming from my dashboard'],
  'If you smell gasoline': ['I smell gas in my car', 'I crashed and smell gas', 'gas is leaking from my truck', 'I spilled gas in my garage'],
  'A car running in the garage': ['can I warm up my car in the garage?', 'I left the car running in the garage'],
  'If the brakes fail': ['my brakes failed', 'the brake pedal is sinking', 'my brakes failed and the emergency brake doesn’t work', 'my car won’t stop'],
  'After a crash': ['I was in a car accident', 'someone rear-ended me', 'I crashed and the screen is broken', 'I hit a deer', 'I backed into a pole', 'a car hit my house'],
  'A car in flood water': ['my car got flooded', 'my car is sinking', 'can I drive through a flooded road?'],
  'Car overheating': ['my car is overheating with the AC on', 'steam from under the hood', 'the temperature gauge is in the red'],
  'Smoke from the exhaust': ['blue smoke from the exhaust', 'my car smokes when I start it'],
  'Flat tire or blowout': ['my tire burst', 'nail in my tire do I need a new one', 'tire is losing air', 'bulge in my tire'],
  'Car broke down or stalled': ['my car died on the highway', 'my car broke down', 'car stalls at lights'],
  'Car won’t start': ['My car won’t start', 'my pickup won’t start', 'my battery is dead', 'I flooded the engine', 'the car died and the lights won’t come on'],
  'A warning light came on': ['A warning light came on', 'check engine light is on', 'the ABS light is on'],
  'Something’s leaking under the car': ['my car is leaking', 'coolant pouring out of my car'],
  'Brake trouble': ['my breaks squeal', 'squeals when I brake', 'low brake fluid in my car'],
  'Something’s wrong with the car': ['my car makes a grinding noise', 'clicking noise when I turn', 'steering is heavy'],
};

const HELP_FOR: Record<string, string> = {
  'Stuck in snow or mud': 'my car is stuck in the mud',
  'What’s it doing?': 'my car',
  'Leaving a child or pet in the car': 'can I leave my dog alone in the car?',
  'Car alarm won’t stop': 'the horn won’t stop',
  'Car stolen or broken into': 'my car was stolen',
  'Key stuck in the ignition': 'my key is stuck in the car ignition',
  'Locked out of the car': 'my daughter locked the keys in the car',
  'Key fob not working': 'key fob not working',
  'Replace a car key': 'I lost my car key',
  'Windshield washer fluid': 'how do I add windshield washer fluid',
  'Wipers that smear or chatter': 'my wipers smear',
  'A chip or crack in the glass': 'a rock hit my windshield',
  'Windows that fog up': 'steamy windows in my car',
  'Cloudy headlights': 'my headlights are cloudy',
  'A light is out on the car': 'my brake lights don’t work',
  'Which oil it takes': 'how much oil does my car take?',
  'Wrong fuel in the tank': 'I put diesel in my gas car',
  'Out of gas': 'I ran out of gas',
  'Which gas to use': 'is premium gas worth it?',
  'Find a towed car': 'my car got towed',
  'Get it towed': 'who do I call for a tow?',
  'Fix it, or get another?': 'should I fix my car or buy a new one?',
  'What the car is worth': 'what is my car worth?',
  'Change the oil yourself': 'how do I change the oil in my car myself?',
  'Oil on the driveway': 'oil stain on the driveway',
  'Check the oil': 'my car is burning oil',
  'After a curb or a pothole': 'I hit a pothole',
  'Tire pressure': 'what tire pressure should I use?',
  'Do I need new tires?': 'when do I need new tires?',
  'Put in a home charger': 'install an EV charger',
  'The battery won’t stay charged': 'the car battery won’t hold a charge',
  'The car won’t charge': 'my EV won’t charge',
  'Car battery': 'how long does a car battery last?',
  'Check for a car recall': 'does my car have a recall?',
  'Water inside the car': 'the trunk floods when it rains',
  'The car’s AC or heat': 'car AC blows warm',
  'Clean up a spill in the car': 'my dog had an accident in the car',
  'What the smell means': 'how do I get rid of the smoke smell in the car?',
  'Change the cabin air filter': 'replace the cabin air filter',
  'Change the engine air filter': 'how do I change the air filter in my car?',
  'Which filter it takes': 'what filters does my car use?',
  'Registration and inspection': 'my brakes failed inspection',
  'A claim on your car insurance': 'auto insurance claim',
  'Ready for a long drive': 'get my car ready for a road trip',
  'The car in winter': 'get my car ready for winter',
  'Get better gas mileage': 'how do I get better gas mileage?',
  'Wash and clean the car': 'wash my car',
  'Find a good shop and a fair price': 'how much is an oil change?',
};

describe('car questions', () => {
  it.each(Object.entries(GUIDE_FOR).flatMap(([title, questions]) => questions.map((q) => [q, title])))('%s → %s', async (question, title) => {
    expect(await titleOf(question)).toBe(title);
  });

  it.each(Object.entries(HELP_FOR).map(([title, q]) => [q, title]))('%s → %s', async (question, title) => {
    expect(await titleOf(question)).toBe(title);
  });

  it('reaches every car guide and every everyday answer', () => {
    expect(Object.keys(GUIDE_FOR).sort()).toEqual(CAR_GUIDES.map((g) => g.title).sort());
    expect(Object.keys(HELP_FOR).sort()).toEqual(CAR_HELP.map((p) => p.title!).sort());
  });

  it('says how often on every reminder button', () => {
    for (const { actions } of [...CAR_GUIDES, ...CAR_HELP]) for (const a of actions ?? []) if (a.task?.kind === 'maintenance') expect(a.task.every, a.label).toBeGreaterThan(0);
  });

  it('gives how often in miles, and the reminder keeps them', async () => {
    const { text, actions } = await ask('How often should I change my oil?');
    expect(text).toMatch(/^Every 5,000 miles or 6 months is typical\. Your owner’s manual has the exact figure\./);
    expect(actions).toEqual([{ label: 'Add a reminder', task: { name: 'Change the oil and filter', kind: 'maintenance', every: 180, miles: 5000 } }]);
    expect((await ask('Remind me to rotate the tires every 7,500 miles')).actions?.[0].task).toMatchObject({ name: 'Rotate the tires', miles: 7500 });
  });
});

describe('danger on the road', () => {
  it.each([
    ['my car stalled on the highway', 'Car broke down or stalled'],
    ['I ran out of gas in the middle of the road', 'Car broke down or stalled'],
    ['flat tire on the side of the highway', 'Flat tire or blowout'],
    ['my brakes feel soft', 'Brake trouble'],
    ['grinding when I brake', 'Brake trouble'],
    ['I lost power steering', 'Something’s wrong with the car'],
    ['my steering wheel locked up while driving', 'Something’s wrong with the car'],
  ])('is answered here, never by the AI: %s', async (question, title) => {
    expect(await ask(question)).toMatchObject({ title, own: 'danger' });
  });

  it.each(['which tire is best for highway driving?', 'my car shakes on the highway', 'my car is parked in the street and won’t start', 'the steering wheel is locked and the key won’t turn', 'my brakes squeal', 'my car seat is stuck on the tracks', 'the drawer is stuck on the tracks'])('is not seen in: %s', async (question) => {
    expect((await ask(question)).own).not.toBe('danger');
  });
});

describe('what stays a house question, with a Pilot in the garage', () => {
  const pilot = home({ items: [car('c1', '2018 Honda Pilot')] });
  it.each([
    ['the pilot light is out', 'No heat'],
    ['warning light on my furnace', 'No heat'],
    ['garage door won’t open', 'Garage door trouble'],
    ['a tree fell on my car', 'Tree or branch down'],
    ['a truck hit my gas meter and I smell gas', 'If you smell gas'],
    ['the CO alarm is going off and the car is running', 'This could be carbon monoxide'],
    ['my dog drank antifreeze', 'If someone swallowed something harmful'],
    ['the battery is dead in my smoke alarm', 'Smoke or CO alarm chirping'],
    ['my Honda mower won’t start', 'Appliance not working'],
    ['recall on my dishwasher', 'Check for a recall'],
    ['water in the basement', 'Water in the basement'],
    ['change the furnace filter', 'Change the HVAC filter'],
    ['when is trash pickup', undefined],
  ])('%s → %s', async (question, title) => {
    expect(await titleOf(question, pilot)).toBe(title);
  });

  it('knows the car by its name', async () => {
    expect(await titleOf('wash the Pilot', pilot)).toBe('Wash and clean the car');
    const { issue } = await ask('my Honda won’t start', pilot);
    expect(issue?.context.subject?.name).toBe('2018 Honda Pilot');
  });
});

describe('this home’s own cars', () => {
  const record = (over: Partial<HomeRecord>): HomeRecord => ({ id: 'r', kind: 'insurance', title: '', fileIds: [], createdAt: '', updatedAt: '', ...over });
  const task = (over: Partial<Task>): Task => ({ id: 't', kind: 'maintenance', name: '', typeId: 'custom', location: '', lastDoneAt: '2026-10-01', intervalDays: 150, recurring: true, status: 'open', createdAt: '', updatedAt: '', ...over });
  const two = home({
    items: [car('crv', '2018 Honda CR-V', { serial: '1HGCM82633A004352', notes: 'Tire size 235/65R17\nPlate 8ABC123' }), car('f150', '2020 Ford F-150 Lariat')],
    tasks: [task({ name: 'Change the oil and filter', typeId: 'car-oil', itemId: 'crv', byMiles: { every: 5000, orDays: 180 } })],
    records: [
      record({ id: 'home', title: 'Home policy', vendor: 'State Farm', phone: '800-555-0199', expiresAt: '2027-05-01' }),
      record({ id: 'auto', title: 'Geico auto policy', vendor: 'Geico', phone: '800-555-0100', expiresAt: '2027-02-01' }),
      record({ id: 'mike', kind: 'contractor', title: 'Mike’s Auto Repair', vendor: 'Mechanic', phone: '555-0123' }),
    ],
  });

  it.each([
    ['vin for the crv', /^VIN 1HGCM82633A004352$/],
    ['how many miles are on the f150?', /^About 62,900 miles by now, at about 12,000 miles a year\. You entered 62,000 miles on Dec 1, 2026\.$/],
    ['how old is the CR-V?', /^It’s a 2018 model, so it’s about 8 years old\.$/],
    ['what’s my tire size?', /^2018 Honda CR-V: Tire size 235\/65R17$/],
    ['what’s my license plate?', /^2018 Honda CR-V: Plate 8ABC123$/],
    ['when is my next oil change?', /^Due Feb 28, 2027, in 2 months\. That’s at about 64,900 miles\.$/],
    ['how many miles until my next oil change?', /^Due Feb 28, 2027/],
    ['call my car insurance', /^Geico · 800-555-0100$/],
    ['call my insurance company', /^State Farm · 800-555-0199$/],
    ['call my mechanic', /^Mechanic · 555-0123$/],
  ])('%s', async (question, text) => {
    expect((await ask(question, two)).text).toMatch(text);
  });

  it('says what a car needs, and links to what its owner may have forgotten', async () => {
    const { title, steps, actions } = await ask('What does the CR-V need?', two);
    expect([title, steps]).toEqual(['2018 Honda CR-V', ['Change the oil and filter: in 2 months']]);
    expect(actions?.[0]).toEqual({ label: 'See 7 jobs people often miss', href: '/property/items/crv?upkeep=1' });
  });

  it('lists what people forget, and leaves out what’s already on the list', async () => {
    const forgotten = await ask('What do people forget to do on a car?');
    expect(forgotten.steps?.map((s) => s.split(':')[0])).toContain('Replace the brake fluid');
    expect(forgotten.actions).toEqual([{ label: 'Add my car', href: '/property/cars?new=1' }]);
    const one = home({ items: [car('c', '2018 Honda CR-V')], tasks: [task({ name: 'Replace the brake fluid', typeId: 'car-brake-fluid', itemId: 'c' })] });
    const mine = await ask('What maintenance am I missing on my car?', one);
    expect(mine.steps?.map((s) => s.split(':')[0])).not.toContain('Replace the brake fluid');
    expect(mine.actions).toEqual([{ label: 'Choose jobs to add', href: '/property/items/c?upkeep=1' }]);
  });

  it('shows the car’s facts in a car guide, and never the home insurance', async () => {
    const { issue } = await ask('someone hit my CR-V', two);
    expect(issue?.guide.id).toBe('car-crash');
    expect(issue?.context.facts.map((f) => `${f.label}: ${f.text}`)).toEqual(['Car insurance: Geico auto policy', '2018 Honda CR-V: About 62,900 miles · VIN 1HGCM82633A004352', 'Your mechanic: Mike’s Auto Repair · 555-0123']);
  });
});
