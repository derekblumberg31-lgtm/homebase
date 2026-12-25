import { describe, expect, it } from 'vitest';
import { emptyData, type HomeData } from '../../data/store';
import type { HomeRecord } from '../../data/types';
import { emergencyLine } from '../safety/safety';
import { sitterSections, sitterText } from './sitter';

const record = (over: Partial<HomeRecord>): HomeRecord => ({ id: over.title ?? 'r', kind: 'note', title: '', fileIds: [], createdAt: '', updatedAt: '', ...over });
const home = (records: HomeRecord[], hasGas?: boolean): HomeData => {
  const data = emptyData();
  return { ...data, records, settings: { ...data.settings, hasGas, healthSteps: { 'water-shutoff': { state: 'done', at: '', note: 'Basement, left of the stairs' } } } };
};

describe('sitter sheet', () => {
  it('holds only what is saved, lists a shared contractor once, and never the insurer', () => {
    const sections = sitterSections(
      home([
        record({ title: 'For a house sitter', notes: 'Feed the cat\n\nTrash on Tuesday' }),
        record({ kind: 'contractor', title: 'Ace', vendor: 'Plumber and electrician', phone: '555-0100' }),
        record({ kind: 'contractor', title: 'No number', vendor: 'HVAC' }),
        record({ kind: 'contractor', title: 'Maria', vendor: 'Neighbor', phone: '555-0122' }),
        record({ kind: 'insurance', title: 'Policy 99', phone: '555-0199' }),
      ]),
    );
    expect(sections.map((s) => s.part)).toEqual(['instructions', 'shutoffs', 'contacts']);
    expect(sections[2].rows).toEqual([
      { label: 'Plumber', value: 'Ace, 555-0100' },
      { label: 'Neighbor', value: 'Maria, 555-0122' },
    ]);
    const text = sitterText('Home', 'Call 911.', sections);
    expect(text).toContain('Feed the cat\nTrash on Tuesday');
    expect(text).toContain('Main water shutoff: Basement, left of the stairs');
    expect(text).not.toContain('Policy 99');
  });
  it('mentions gas unless the home has none', () => {
    expect(emergencyLine(home([]))).toMatch(/smell gas/);
    expect(emergencyLine(home([], false))).toBe('In an emergency, call 911 first.');
    expect(sitterSections(emptyData())).toEqual([]);
  });
});
