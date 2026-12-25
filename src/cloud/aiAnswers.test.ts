import { expect, it } from 'vitest';
import { plainReply } from './aiAnswers';

it('shows a model reply as plain text and keeps its lines', () => {
  expect(plainReply('## Steps\n\n1. Rub it on.\n2. **Dry well**.\n* Soapy water\n- A 2 - 3 inch `screw`\n')).toBe('Steps\n\n1. Rub it on.\n2. Dry well.\n• Soapy water\n• A 2 - 3 inch screw');
});
