import { describe, expect, it } from 'vitest';
import { guessFields, inferTask } from './infer';

describe('a guess from the words typed', () => {
  it('takes trouble as a repair, not as the yearly job for the same thing', () => {
    for (const text of ['Water heater is leaking', 'Dishwasher not draining', 'Dryer won’t start', 'Furnace is noisy', 'Fix the gutters']) expect(inferTask(text)?.kind, text).toBe('repair');
    for (const text of ['Flush the water heater', 'Clean the dryer vent', 'Replace the furnace filter', 'Test the smoke alarms']) expect(inferTask(text)?.kind, text).toBe('maintenance');
  });

  it('takes a plain “filter” as the furnace’s, unless another one is named', () => {
    for (const text of ['Change the filter', 'filter', 'New filters']) expect(inferTask(text)?.typeId, text).toBe('hvac-1');
    for (const text of ['Replace the fridge water filter', 'RO pre-filter', 'Clean the range hood filter']) expect(inferTask(text)?.typeId, text).not.toBe('hvac-1');
  });
});

describe('what the form fills in from the words typed', () => {
  const none = new Set<string>();
  const filter = inferTask('Replace the furnace filter')!;
  const leak = inferTask('Fix the leaky tap')!;

  it('decides whether a job repeats when nobody has said', () => {
    expect(guessFields(filter, none)).toMatchObject({ kind: 'maintenance', intervalDays: 90, category: 'air' });
    expect(guessFields(leak, none)).toMatchObject({ kind: 'repair', category: 'water' });
  });

  it('keeps “One-off task” or “Repeating task” from the + menu, and still fills in the rest', () => {
    for (const [guess, chosen, category] of [[filter, 'repair', 'air'], [leak, 'maintenance', 'water']] as const) {
      const fields = guessFields(guess, none, chosen);
      expect(fields.category).toBe(category);
      expect(fields.kind).toBeUndefined();
      expect(fields.intervalDays).toBeUndefined();
    }
    // A one-off can still turn out to be a project.
    expect(guessFields(inferTask('Paint the hallway')!, none, 'repair').kind).toBe('project');
  });
});
