import { describe, expect, it } from 'vitest';
import { plainReply, readReply } from './aiAnswers';

it('shows a model reply as plain text and keeps its lines', () => {
  expect(plainReply('<think>Hmm.</think>## Steps\n\n1. Rub it on.\n2. **Dry well**.\n* Soapy water\n- A 2 - 3 inch `screw`\n')).toBe('Steps\n\n1. Rub it on.\n2. Dry well.\n• Soapy water\n• A 2 - 3 inch screw');
  expect(plainReply('Fine so far. <think>And the')).toBe('Fine so far.');
});

describe('a reply that streams in', () => {
  const line = (content: string, finish: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;
  /** Sent in pieces of a few bytes, so lines and letters are split where the network likes. */
  const stream = (sent: string, size = 7, breaks = false) => {
    const bytes = new TextEncoder().encode(sent);
    let at = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at < bytes.length) controller.enqueue(bytes.slice(at, (at += size)));
        else if (breaks) controller.error(new Error('gone'));
        else controller.close();
      },
    });
  };

  it('is put together in order, with the text so far on the way', async () => {
    const seen: string[] = [];
    const text = await readReply(stream(`${line('Turn it ')}: keep-alive\n\n${line('off. It’s ')}${line('90°.', 'stop')}data: [DONE]\n\n`), (t) => seen.push(t));
    expect(text).toBe('Turn it off. It’s 90°.');
    expect(seen).toEqual(['Turn it', 'Turn it off. It’s', 'Turn it off. It’s 90°.']);
  });
  it('ends at a whole sentence when it is cut off', async () => {
    expect(await readReply(stream(line('1. Close the valve.\n2. Open the') + line('', 'length')), () => {})).toBe('1. Close the valve.');
    expect(await readReply(stream(line('1. Close the valve.\n2. '), 7, true), () => {})).toBe('1. Close the valve.');
  });
  it('is empty when nothing usable came', async () => {
    expect(await readReply(stream('data: not json\n\n'), () => {})).toBe('');
    expect(await readReply(stream(line('Well, first')), () => {})).toBe('');
  });
});
