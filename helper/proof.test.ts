import { expect, it } from 'vitest';
import { proofOf } from './proof';

it('is the same for both who have the key, and another for any other key, place or question', async () => {
  const proof = await proofOf('mine', 47821, 'a-question');
  expect(proof).toMatch(/^[\da-f]{64}$/);
  expect(await proofOf('mine', 47821, 'a-question')).toBe(proof);
  expect(await proofOf('other', 47821, 'a-question')).not.toBe(proof);
  // So a program at one place can't pass off the helper's answer at another as its own.
  expect(await proofOf('mine', 47822, 'a-question')).not.toBe(proof);
  expect(await proofOf('mine', 47821, 'another')).not.toBe(proof);
});
