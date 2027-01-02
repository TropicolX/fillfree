import { expect, it } from 'vitest';
import { misfit } from './shape';

const LETTER = {
  type: 'object',
  properties: {
    tone: { type: 'string', enum: ['warm', 'plain'] },
    lines: { type: 'array', items: { type: 'string' } },
    note: { type: ['string', 'null'] },
  },
  required: ['tone', 'lines'],
};

it.each([
  [{ tone: 'warm', lines: ['Dear all'], note: null }, undefined],
  [{ tone: 'warm', lines: [] }, undefined],
  ['warm', '"value" must be a JSON object'],
  [[], '"value" must be a JSON object'],
  [{ lines: [] }, '"value".tone is missing'],
  [{ tone: 'loud', lines: [] }, '"value".tone must be one of "warm", "plain"'],
  [{ tone: 'warm', lines: 'Dear all' }, '"value".lines must be a list'],
  [{ tone: 'warm', lines: ['Dear all', 3] }, '"value".lines[1] must be text'],
  [{ tone: 'warm', lines: [], note: 3 }, '"value".note must be text or null'],
])('says what keeps %j from fitting', (value, wrong) => {
  expect(misfit(value, LETTER)).toBe(wrong);
});

it('leaves a schema it can’t read to fillfree', () => {
  expect(misfit(3, { $ref: '#/somewhere' })).toBeUndefined();
  expect(misfit(3, true)).toBeUndefined();
});
