import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord, HomeSystem } from '../../data/types';

let home: HomeData;
vi.mock('../../data/DataProvider', () => ({ useData: () => home, useStore: () => ({}), useNow: () => Date.now() }));
// The real one loads the scanner's browser scripts, which these pages never run.
vi.mock('../../engine/label/labelReader', () => ({}));

const { RoomsPage } = await import('./RoomsPage');
const { SystemPage } = await import('./SystemsPage');

const at = '2026-10-27T00:00:00.000Z';
const system = (fields: Partial<HomeSystem>): HomeSystem => ({ id: 's', kind: 'heating', name: 'Gas furnace', createdAt: at, updatedAt: at, ...fields });

function page(path: string, data: Partial<HomeData>) {
  home = { ...emptyData(), ...data };
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/property/rooms" element={<RoomsPage />} />
        <Route path="/property/systems/:systemId" element={<SystemPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The text of each row on the page, a space between its parts. */
function rows(path: string, data: Partial<HomeData>) {
  const html = page(path, data);
  return [...html.matchAll(/<(a|button|div)[^>]* class="row[ "].*?<\/\1>/g)].map(([row]) => row.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

describe('one system', () => {
  const missing = (fields: Partial<HomeSystem>) => rows('/property/systems/s', { systems: [system(fields)] }).find((row) => row.startsWith('Add missing details'));

  it('asks only for what is missing, and for no label on things that have none', () => {
    expect(missing({ brand: 'Carrier' })).toBe('Add missing details Model number, serial number, install date');
    expect(missing({ kind: 'roof', name: 'Roof' })).toBe('Add missing details Install date');
    expect(missing({ brand: 'Carrier', model: '59TP6', serial: '3318', installYear: 2017 })).toBeUndefined();
  });

  it('says how old it is once: in the note at the top when it is past its usual life, otherwise by its install date', () => {
    const year = new Date().getFullYear();
    const installed = (age: number) => rows('/property/systems/s', { systems: [system({ installYear: year - age })] }).find((row) => row.startsWith('Installed'));
    expect(installed(9)).toBe(`Installed 9 years old · Usually lasts about 18 years ${year - 9}`);
    expect(installed(30)).toBe(`Installed ${year - 30}`);
  });
});

it('offers a claim on the warranty even when an insurance policy ends first', () => {
  const year = new Date().getFullYear();
  const cover = (id: string, kind: HomeRecord['kind'], expiresAt: string): HomeRecord => ({ id, kind, title: `Furnace ${kind}`, systemId: 's', expiresAt, fileIds: [], createdAt: at, updatedAt: at });
  const policy = cover('p', 'insurance', `${year + 1}-02-01`);
  const shown = (records: HomeRecord[]) => page('/property/systems/s', { systems: [system({})], records });
  expect(shown([policy, cover('w', 'warranty', `${year + 3}-05-01`)])).toContain('Make a claim');
  expect(shown([policy])).not.toContain('Make a claim');
});

it('counts a room’s systems with its belongings, and doesn’t repeat its name as its floor', () => {
  const room = (id: string, name: string, floor?: string) => ({ id, name, floor, createdAt: at });
  const data = { rooms: [room('b', 'Basement', 'Basement'), room('a', 'Attic', 'Top floor'), room('c', 'Cellar', 'Cellar')], systems: [system({ roomId: 'b' })] };
  expect(rows('/property/rooms', data)).toEqual(['Attic Top floor', 'Basement 1 item', 'Cellar']);
});
