import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyData } from '../../data/store';
import { GUIDES, taskHref } from './guides';
import { LocalGuideProvider } from './provider';

const NOW = new Date('2026-10-27T19:00:00').getTime();
const ask = (question: string) => LocalGuideProvider.answer(question, emptyData(), NOW);

const COMMON: [string, RegExp][] = [
  ['Hi', /Hello/],
  ['good morning!', /Hello/],
  ['How are you?', /Ready/],
  ['Thanks so much', /welcome/],
  ['ok', /Okay/],
  ['bye', /Bye/],
  ['It’s fixed now', /Log it/],
  ['that didn’t work', /professional/],
  ['help', /911/],
  ['What can you do?', /own words/],
  ['Are you an AI?', /not an AI/],
  ['Where do I start?', /shutoff|worth the most/],
  ['How do I add a task?', /Tap \+/],
  ['How do I mark a job done?', /circle/],
  ['How do I check off a job?', /circle/],
  ['How do I move a job to next week?', /Snooze/],
  ['Is this app safe?', /this device/],
  ['What is your privacy policy?', /this device/],
  ['How can I save a receipt?', /photo/],
  ['how do i back up my data', /Save a backup/],
  ['How do I move to a new phone?', /backup file/],
  ['Can you send me notifications?', /while it’s open/],
  ['How do I turn on dark mode', /Appearance/],
  ['Is my data private?', /this device/],
  ['How often should I change my furnace filter?', /Every 3 months/],
  ['how often should i clean the gutters', /Every 6 months/],
  ['Where is my water shutoff?', /haven’t saved/],
  ['Where’s the breaker panel?', /haven’t saved/],
  ['What’s the wifi password?', /household note/],
  ['My toilet keeps running', /flapper/],
  ['low water pressure in the shower', /one tap/],
  ['garage door won’t close', /simple/],
  ['There are ants in my kitchen', /food, water/],
  ['mold in the bathroom', /damp/],
  ['How do I patch a hole in the wall?', /size/],
  ['My lights keep flickering', /Several/],
  ['How do I find a good plumber?', /checking/],
  ['Do I need a permit for a deck?', /building department/],
  ['going on vacation next month', /flood/],
  ['call poison control', /1-800-222-1222/],
  ['Who do I call?', /what’s wrong/],
  ['add my dishwasher', /Home Inventory/],
  ['add a warranty', /end date/],
  ['how do I delete my account', /Delete my account/],
  ['can I use this on my iPad?', /browser/],
  ['When should I change my filter?', /Every 3 months/],
  ['How often should I test the smoke alarms?', /Every month/],
];

describe('common phrases', () => {
  it.each(COMMON)('%s', async (question, expected) => {
    expect((await ask(question)).text).toMatch(expected);
  });

  it('never lets small talk or app help hide danger or a real problem', async () => {
    expect((await ask('help, there’s a fire')).title).toBe('Fire, smoke or sparks');
    expect((await ask('hi I smell gas, how do I add a task')).title).toBe('If you smell gas');
    expect((await ask('hello, the sink is leaking')).title).toBe('Water leak');
    expect((await ask('My drain is backing up')).title).toBe('Clogged drain or toilet');
    expect((await ask('how do I fix a sink that backs up')).title).toBe('Clogged drain or toilet');
  });

  it('still answers every question the first screen has ever offered', async () => {
    const offered = [
      'There’s water leaking under the sink',
      'The heat isn’t working',
      'My smoke alarm keeps chirping',
      'The power is out in part of the house',
      'My dishwasher stopped working',
      'My toilet keeps running',
      'What should I maintain this month?',
      'What’s due this week?',
      'Find the warranty for my water heater',
      'Which warranties are ending soon?',
      'Where is my water shutoff?',
      'How often should I change my HVAC filter?',
      'What can you do?',
    ];
    for (const q of offered) expect((await ask(q)).unmatched, q).toBeUndefined();
  });

  it.each(['How do I scan a key?', 'How can I identify a key?', 'Identify a key', 'Which key is this?'])('leads to Scan a key: %s', async (question) => {
    expect((await ask(question)).actions).toContainEqual({ label: 'Scan a key', href: '/property/identify-key' });
  });

  it('only links to screens that exist', () => {
    const app = readFileSync('src/app/App.tsx', 'utf8');
    const source = ['phrases', 'saved', 'guides', 'carGuides', 'carAnswers'].map((file) => readFileSync(`src/features/assistant/${file}.ts`, 'utf8')).join('');
    const paths = [...source.matchAll(/'(\/(?:home|property|tasks|records|settings|legal|search)[^'$]*)'/g)].map((m) => m[1].split(/[?#]/)[0]);
    expect(paths.length).toBeGreaterThan(50);
    for (const path of paths) expect(app, path).toContain(`path="${path}"`);
  });
});

describe('adding a job by asking', () => {
  // NOW is Tuesday, October 27, 2026.
  it.each([
    ['Remind me to clean the gutters', { name: 'Clean the gutters', kind: 'maintenance', every: 180, due: undefined }],
    ['Remind me every month to test the smoke alarms', { name: 'Test the smoke alarms', kind: 'maintenance', every: 30, due: undefined }],
    ['remind me to change the filter every 2 months', { name: 'Change the filter', kind: 'maintenance', every: 60, due: undefined }],
    ['Can you remind me to call Ana tomorrow?', { name: 'Call Ana', kind: 'repair', every: undefined, due: '2026-10-28' }],
    ['Add fix the gate to my list', { name: 'Fix the gate', kind: 'repair', every: undefined, due: undefined }],
    ['Schedule the plumber for Friday', { name: 'Schedule the plumber', kind: 'repair', every: undefined, due: '2026-10-30' }],
    ['Remind me on March 3 to call the roofer', { name: 'Call the roofer', kind: 'repair', every: undefined, due: '2027-03-03' }],
    ['Remind me in 2 weeks to check the leak', { name: 'Check the leak', kind: 'repair', every: undefined, due: '2026-11-10' }],
  ])('%s', async (question, task) => {
    expect((await ask(question)).actions).toEqual([{ label: 'Add this job', task }]);
  });

  it('explains how, when there’s no job in the message', async () => {
    for (const q of ['create a task', 'new reminder', 'Remind me']) expect((await ask(q)).actions?.some((a) => a.task), q).toBeFalsy();
  });

  it('opens the form with how often and when filled in', () => {
    expect(taskHref({ name: 'Test the alarms', kind: 'maintenance', every: 30, due: '2026-11-01' })).toBe('/tasks?new=1&kind=maintenance&name=Test+the+alarms&every=30&due=2026-11-01');
    expect(taskHref({ name: 'Fix the gate', kind: 'repair' })).toBe('/tasks?new=1&kind=repair&name=Fix+the+gate');
  });

  it('says how often on every reminder button, so a monthly one doesn’t open as every three months', () => {
    for (const { actions } of GUIDES) for (const a of actions ?? []) if (a.task?.kind === 'maintenance') expect(a.task.every, a.label).toBeGreaterThan(0);
  });
});
