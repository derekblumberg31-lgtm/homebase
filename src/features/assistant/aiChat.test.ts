import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord, HomeSystem, Item, Property, ServiceEvent, Task } from '../../data/types';
import { guideNotes, homeSheet, replyBlocks, staysBuiltIn, turnsFor, type Message } from './aiChat';
import { LocalGuideProvider } from './provider';

const NOW = new Date('2026-12-29T12:00:00').getTime();
const at = '2026-01-01T00:00:00.000Z';
const base = { createdAt: at, updatedAt: at };
const home = (over: Partial<HomeData>): HomeData => ({ ...emptyData(), ...over });
const ask = (question: string, data: HomeData = emptyData()) => LocalGuideProvider.answer(question, data, NOW);

const furnace: HomeSystem = { id: 's1', kind: 'heating', name: 'Gas furnace', brand: 'Carrier', installYear: 2011, warrantyExpires: '2027-03-01', ...base };
const washer: Item = { id: 'i1', kind: 'appliance', name: 'Washer', brand: 'LG', model: 'WM3400', purchaseDate: '2021-05-01', photos: [], ...base };
const honda: Item = { id: 'c1', kind: 'vehicle', name: '2018 Honda CR-V', brand: 'Honda', model: 'CR-V', photos: [], car: { fuel: 'gas', awd: true, milesPerYear: 12_000, readings: [{ at: '2026-12-01', miles: 62_000 }] }, ...base };
const oil: Task = { id: 't1', kind: 'maintenance', name: 'Change the oil', typeId: 'custom', location: '', itemId: 'c1', lastDoneAt: '2026-06-01', intervalDays: 180, byMiles: { every: 5000, orDays: 180 }, recurring: true, status: 'open', ...base };
const flush: ServiceEvent = { id: 'e1', date: '2026-10-02', title: 'Flushed the water heater', createdAt: at };

describe('what the AI is told about the home', () => {
  it('lists the things, cars, jobs and warranties that matter to an answer', () => {
    const sheet = homeSheet(home({ property: { id: 'property', nickname: 'x', type: 'house', yearBuilt: 1987, ownership: 'own', ...base } as unknown as Property, systems: [furnace], items: [washer, honda], tasks: [oil], serviceEvents: [flush] }), NOW);
    expect(sheet).toBe(
      [
        'Today: Tuesday, December 29, 2026, winter',
        'Home: House, built in 1987',
        'Systems:',
        '- Gas furnace (Carrier), from 2011, about 15 years old, most last around 18 years',
        'Appliances:',
        '- Washer (LG WM3400), from 2021, about 5 years old',
        'Cars:',
        '- 2018 Honda CR-V, gas, all-wheel drive, about 62,900 miles, drives about 12,000 miles a year',
        'Open jobs, most urgent first:',
        '- Change the oil, for the 2018 Honda CR-V, 1 month overdue, every 5,000 miles or 6 months',
        'Warranties:',
        '- Gas furnace warranty, ends Mar 1, 2027',
        'Finished lately:',
        '- Flushed the water heater, Oct 2, 2026',
      ].join('\n'),
    );
  });

  it('never has an address, a person, a note, a place, a code, a key, a photo, a serial number, a VIN or a price', () => {
    const s = 'SECRET';
    const data = home({
      property: { id: 'property', nickname: s, address: s, type: 'house', sqft: 9999, notes: s, ...base } as unknown as Property,
      rooms: [{ id: 'r', name: s, floor: s, notes: s, ...base }] as HomeData['rooms'],
      systems: [{ ...furnace, serial: s, location: s, notes: s, roomId: 'r', contractorId: 'p' }],
      items: [
        { ...washer, serial: s, notes: s, value: 9999, roomId: 'r', contractorId: 'p' },
        { ...honda, serial: s, notes: s, value: 9999 },
        { id: 'k', kind: 'key', name: s, notes: s, photos: [], ...base },
        { id: 'f', kind: 'furniture', name: s, notes: s, photos: [], ...base },
      ],
      tasks: [{ ...oil, notes: s, location: s, cost: 9999, roomId: 'r' }],
      records: [
        { id: 'p', kind: 'contractor', title: s, vendor: s, phone: s, email: s, notes: s, fileIds: [], ...base },
        { id: 'n', kind: 'note', title: s, notes: s, fileIds: [], ...base },
        { id: 'in', kind: 'insurance', title: s, vendor: s, notes: s, expiresAt: '2027-06-01', fileIds: [], ...base },
        { id: 'w', kind: 'warranty', title: 'Washer warranty', vendor: s, phone: s, notes: s, expiresAt: '2027-06-01', amount: 9999, fileIds: [], ...base },
      ] as HomeRecord[],
      serviceEvents: [{ ...flush, provider: s, notes: s, cost: 9999 }],
    });
    const sheet = homeSheet(data, NOW);
    expect(sheet).toContain('Washer warranty');
    expect(sheet).not.toMatch(/SECRET|9,?999/);
  });

  it('stays short in a home with a lot in it', () => {
    const many = <T extends { id: string; name: string }>(one: T) => Array.from({ length: 60 }, (_, n) => ({ ...one, id: `${one.id}-${n}`, name: `${one.name} ${n} ${'long '.repeat(30)}` }));
    const sheet = homeSheet(home({ systems: many(furnace), items: [...many(washer), ...many(honda)], tasks: many(oil) }), NOW);
    expect(sheet.length).toBeLessThanOrEqual(4000);
    expect(sheet).toMatch(/^Today: /);
  });
});

describe('what stays built in with AI on', () => {
  it('danger always, saved facts for a short question, and small talk until there is a chat', async () => {
    for (const q of ['I smell gas', 'my child drank drain cleaner', 'help', 'poison control number', 'there is smoke in the kitchen']) {
      expect(staysBuiltIn(await ask(q), q, true), q).toBe(true);
    }
    for (const q of ['What’s due this week?', 'How often should I flush the water heater?', 'Remind me to check the gutters every 6 months', 'How do I back up my data?']) {
      expect(staysBuiltIn(await ask(q), q, true), q).toBe(true);
    }
    for (const q of ['hello', 'thanks', 'It didn’t work', 'What do I do next?']) {
      expect(staysBuiltIn(await ask(q), q, false), q).toBe(true);
      expect(staysBuiltIn(await ask(q), q, true), q).toBe(false);
    }
  });

  it('a problem goes to the AI, and so does a long story that only mentions something saved', async () => {
    for (const q of ['My toilet keeps running', 'How do I hang a heavy mirror?', 'What color should I paint the den?', 'What should I do this weekend?']) expect(staysBuiltIn(await ask(q), q, false), q).toBe(false);
    expect(staysBuiltIn({ text: '', source: '', own: 'saved' }, 'My washer has been making a loud thumping noise for a week and I wonder if the warranty covers it', false)).toBe(false);
  });

  it('only general advice is passed on as notes, never an answer from what is saved', async () => {
    expect(guideNotes(await ask('My toilet keeps running'))).toMatch(/flapper/i);
    expect(guideNotes(await ask('What’s due this week?', home({ tasks: [oil] })))).toBe('');
    expect(guideNotes(await ask('qwerty zxcvb'))).toBe('');
  });
});

it('sends the last turns of typed text and AI replies, and nothing a built-in answer said', () => {
  const built: Message = { id: '2', role: 'assistant', answer: { text: 'SECRET', source: 'Your home' } };
  const chat: Message[] = [{ id: '1', role: 'user', text: 'Where is the shutoff?' }, built, { id: '3', role: 'user', text: 'The sink leaks' }, { id: '4', role: 'assistant', text: 'Close the valve.' }, { id: '5', role: 'user', text: 'Done' }, { id: '6', role: 'assistant', writing: true, text: 'Next' }];
  expect(turnsFor(chat)).toEqual([
    { role: 'user', content: 'Where is the shutoff?' },
    { role: 'assistant', content: '(Homebase showed its own answer to this.)' },
    { role: 'user', content: 'The sink leaks' },
    { role: 'assistant', content: 'Close the valve.' },
    { role: 'user', content: 'Done' },
  ]);
  expect(turnsFor([{ id: '0', role: 'user', text: 'Typed with AI off', local: true }, { ...built, id: '0a' }, ...chat])[0].content).toMatch(/^Where is/);
  const long = Array.from({ length: 20 }, (_, n): Message => ({ id: String(n), role: n % 2 ? 'assistant' : 'user', text: `${n} ${'x'.repeat(3000)}` }));
  const sent = turnsFor([...long, { id: 'last', role: 'user', text: 'And now?' }]);
  expect(sent.length).toBeLessThanOrEqual(7);
  expect(sent[0].role).toBe('user');
  expect(sent.at(-1)).toEqual({ role: 'user', content: 'And now?' });
  expect(Math.max(...sent.map((t) => t.content.length))).toBeLessThanOrEqual(1000);
});

it('breaks a reply into paragraphs and lists, and counts on after a break', () => {
  expect(replyBlocks('Try this:\n1. Turn it off.\n2. Wait.\n\n• A towel helps.\n\n3. Turn it on.\nDone.')).toEqual([
    { list: undefined, start: undefined, lines: ['Try this:'] },
    { list: 'ol', start: 1, lines: ['Turn it off.', 'Wait.'] },
    { list: 'ul', start: undefined, lines: ['A towel helps.'] },
    { list: 'ol', start: 3, lines: ['Turn it on.'] },
    { list: undefined, start: undefined, lines: ['Done.'] },
  ]);
});
