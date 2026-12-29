import { expect, it } from 'vitest';
import { megabytes } from './memory.fixture';
import { memorySaid } from './memory';

it('says the most memory taken, though it’s been let go since', () => {
  const before = Number.parseFloat(memorySaid());
  expect(memorySaid()).toMatch(/^\d+\.\d GB of memory at most$/);
  expect(megabytes(300)).toHaveLength(300 * 1e6);
  expect(Number.parseFloat(memorySaid())).toBeGreaterThanOrEqual(before + 0.2);
});
