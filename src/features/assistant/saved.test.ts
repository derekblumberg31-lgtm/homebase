import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import { LocalGuideProvider } from './provider';

const NOW = new Date('2026-10-27T19:00:00').getTime();
const at = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const row = { fileIds: [], ...at };

const home: HomeData = {
  ...emptyData(),
  rooms: [
    { id: 'k', name: 'Kitchen', ...at },
    { id: 'b', name: 'Basement', ...at },
    { id: 'l', name: 'Living room', notes: 'Paint: Simply White, eggshell', ...at },
  ],
  systems: [
    { id: 's1', kind: 'heating', name: 'Gas furnace', brand: 'Carrier', model: '59TP6', serial: '3318A', installYear: 2017, warrantyExpires: '2027-08-01', roomId: 'b', ...at },
    { id: 's2', kind: 'roof', name: 'Roof', installYear: 2006, ...at },
  ],
  items: [
    { id: 'i1', kind: 'appliance', name: 'Dishwasher', brand: 'Bosch', model: 'SHP65', purchaseDate: '2024-05-02', value: 899, roomId: 'k', photos: [], ...at },
    { id: 'i2', kind: 'appliance', name: 'Fridge', brand: 'LG', model: 'LRFXS', purchaseDate: '2023-12-11', roomId: 'k', photos: [], ...at },
    { id: 'i3', kind: 'appliance', name: 'Garage fridge', brand: 'GE', photos: [], ...at },
    { id: 'i4', kind: 'appliance', name: 'Washer', brand: 'LG', model: 'WM4000', photos: [], ...at },
  ],
  records: [
    { id: 'r1', kind: 'warranty', title: 'Kitchen warranty', itemId: 'i1', expiresAt: '2027-05-02', ...row },
    { id: 'r2', kind: 'contractor', title: 'Rivera Plumbing', vendor: 'Plumber', phone: '(555) 010-0100', ...row },
    { id: 'r3', kind: 'manual', title: 'Dishwasher manual', itemId: 'i1', ...row },
    { id: 'r4', kind: 'receipt', title: 'Fridge receipt', itemId: 'i2', amount: 1899, ...row },
    { id: 'r5', kind: 'note', title: 'What to buy', notes: 'Furnace filter: 16x25x1\nSmoke alarm batteries: 9V', ...row },
    { id: 'r6', kind: 'note', title: 'Garage', notes: 'Door code 4821', ...row },
    { id: 'r8', kind: 'contractor', title: 'Northside Heating & Air', phone: '555-0142', ...row },
    { id: 'r9', kind: 'insurance', title: 'Homeowners policy', vendor: 'State Farm', phone: '800-555-0199', expiresAt: '2027-05-04', ...row },
    { id: 'r10', kind: 'warranty', title: 'Furnace parts warranty', vendor: 'Carrier', systemId: 's1', ...row },
    { id: 'r7', kind: 'note', title: 'Paint colors', notes: 'Kitchen: Agreeable Gray\nHallway: Alabaster', ...row },
  ],
  tasks: [
    { id: 't1', kind: 'maintenance', name: 'Change HVAC filter', typeId: 'custom', location: 'Basement', lastDoneAt: '2026-08-20', intervalDays: 90, recurring: true, status: 'open', ...at },
    { id: 't2', kind: 'repair', name: 'Fix leaky tap', typeId: 'custom', location: 'Kitchen', lastDoneAt: '2026-10-01', dueDate: '2026-10-20', intervalDays: 30, recurring: false, status: 'open', ...at },
  ],
  serviceEvents: [
    { id: 'e1', title: 'Clean the gutters', date: '2026-04-30', provider: 'Self', cost: 0, ...at },
    { id: 'e2', title: 'Yearly service', date: '2026-02-03', provider: 'Acme Heating', cost: 140, systemId: 's1', ...at },
    { id: 'e3', title: 'Furnace tune-up', date: '2025-01-15', provider: 'Northside Heating & Air', cost: 129, systemId: 's1', ...at },
  ],
};

/** The whole answer as one line: title, text, steps. */
async function said(question: string, data = home) {
  const { title, text, steps } = await LocalGuideProvider.answer(question, data, NOW);
  return [title, text, ...(steps ?? [])].filter(Boolean).join(' | ');
}

describe('looks up what this home has saved', () => {
  it.each([
    // Its things
    ['What’s the model number of my furnace?', 'Gas furnace | Carrier 59TP6.'],
    ['serial number for the furnace', 'Gas furnace | Serial number: 3318A.'],
    ['What brand is my LG washer?', 'Washer | LG WM4000.'],
    ['How old is my LG fridge?', 'Fridge | Bought Dec 11, 2023, so it’s about 2 years old.'],
    ['Where is the garage fridge?', 'Garage fridge | You haven’t saved where it is yet.'],
    ['Where is my furnace?', 'Gas furnace | You saved: Basement.'],
    ['What did we pay for the LG fridge?', 'Fridge | Fridge receipt: $1,899.'],
    ['What did the dishwasher cost?', 'Dishwasher | You valued it at $899.'],
    // Papers, found by what they're linked to as well as by title
    ['Is my dishwasher still under warranty?', 'Kitchen warranty | Here’s what you saved: | Kitchen warranty · ends May 2, 2027'],
    // Saved without a date, but its system has one.
    ['When does my furnace warranty end?', 'Furnace parts warranty | Here’s what you saved: | Furnace parts warranty · ends Aug 1, 2027 · Carrier'],
    ['dishwasher manual', 'Dishwasher manual | Here’s what you saved: | Dishwasher manual'],
    // People
    ['What’s the plumber’s number?', 'Rivera Plumbing | Plumber · (555) 010-0100'],
    ['call the plumber', 'Rivera Plumbing | Plumber · (555) 010-0100'],
    ['call northside', 'Northside Heating & Air | 555-0142'],
    ['What’s Rivera’s number?', 'Rivera Plumbing | Plumber · (555) 010-0100'],
    ['phone state farm', 'Homeowners policy | State Farm · 800-555-0199'],
    // Colors and sizes
    ['What color is the living room?', 'Living room: Paint: Simply White, eggshell'],
    ['What color is the kitchen?', 'Kitchen: Agreeable Gray'],
    ['What color is the bathroom?', 'You haven’t saved that color yet. Put it in What to buy, and you’ll have it with you in the store.'],
    ['What size filter do I need?', 'Furnace filter: 16x25x1'],
    // History, from the service log, a linked system and repeating jobs
    ['When were the gutters last cleaned?', 'Clean the gutters was last done on Apr 30, 2026 by Self.'],
    ['Who serviced the furnace?', 'Yearly service was last done on Feb 3, 2026 by Acme Heating, for $140.'],
    ['Who did my furnace tune-up?', 'Furnace tune-up was last done on Jan 15, 2025 by Northside Heating & Air, for $129.'],
    ['How much did the furnace tune-up cost?', 'Furnace tune-up was last done on Jan 15, 2025 by Northside Heating & Air, for $129.'],
    ['How much did the furnace cost?', 'Gas furnace | You haven’t saved what it cost yet.'],
    ['When did I last change the filter?', 'Change HVAC filter was last done on Aug 20, 2026.'],
    // Costs
    ['How much did we spend this year?', 'You’ve logged $140 in 2026, across 2 jobs.'],
    ['How much have we spent on the furnace?', 'You’ve logged $269 on Gas furnace, across 2 jobs.'],
    // The list of jobs
    ['When is the leaky tap due?', 'Fix leaky tap | Was due Oct 20, 2026, 1 week over.'],
    ['Is the HVAC filter due?', 'Change HVAC filter | Due Nov 18, 2026, in 3 weeks.'],
    ['What’s due in March?', 'Nothing is due in March. The next task is Fix leaky tap, due Oct 20, 2026.'],
    ['How long does a roof last?', 'Most last around 22 years. Roof was installed in 2006, so it’s about 20 years old. Wear matters more than age, so have it looked at once it’s past halfway.'],
    ['Show me my appliances', '4 appliances | What you’ve saved: | Dishwasher | Fridge | Garage fridge | Washer'],
  ])('%s', async (question, answer) => {
    expect(await said(question)).toBe(answer);
  });

  it('says what is missing and where to add it', async () => {
    const empty = emptyData();
    expect(await said('What’s the plumber’s number?', empty)).toContain('You haven’t saved a plumber yet');
    expect(await said('What’s the model number of my furnace?', empty)).toContain('You haven’t added that yet');
    expect(await said('Where is my drill?', empty)).toContain('I don’t see “drill” in what you’ve saved');
    expect(await said('How old is my house?', empty)).toBe('You haven’t saved when your home was built yet.');
    expect((await LocalGuideProvider.answer('Dishwasher receipt', home, NOW)).actions).toEqual([{ label: 'Add a receipt', href: '/records?new=receipt&itemId=i1' }]);
  });

  it('never shows a saved code in the chat', async () => {
    const answer = await LocalGuideProvider.answer('What’s the garage code?', home, NOW);
    expect(JSON.stringify(answer)).not.toContain('4821');
    expect(answer.actions).toEqual([{ label: 'Open Garage', href: '/records/r6' }]);
    // "Smoke alarm batteries" on the shopping list isn't an alarm code.
    expect(await said('What’s the alarm code?')).toContain('You haven’t saved that yet');
  });

  it('leaves a fault, or advice, to the guides', async () => {
    expect(await said('The fridge we bought last year stopped cooling')).toContain('Appliance not working');
    expect(await said('Where is the reset button on my furnace?')).toContain('No heat');
    expect(await said('Where is the leak coming from?')).toContain('Water leak');
    expect(await said('Should I call a plumber for a clogged toilet?')).toContain('Clogged drain or toilet');
  });
});
