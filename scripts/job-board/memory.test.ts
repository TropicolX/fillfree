import { expect, it, vi } from 'vitest';
import { megabytes } from './memory.fixture';
import { memorySaid } from './memory';

it('says the most memory taken, though it’s been let go since', () => {
  const before = Number.parseFloat(memorySaid());
  expect(megabytes(300)).toHaveLength(300 * 1e6);
  expect(Number.parseFloat(memorySaid())).toBeGreaterThanOrEqual(before + 0.2);
});

it('says how long it has kept processors at work, its own time and the system’s', () => {
  const usage = { ...process.resourceUsage(), maxRSS: 4.4 * 1024 ** 2 };
  const spy = vi
    .spyOn(process, 'resourceUsage')
    .mockReturnValue({ ...usage, userCPUTime: 150_000_000, systemCPUTime: 30_000_000 });
  expect(memorySaid()).toBe('4.4 GB of memory at most, 3.0 processor minutes');
  spy.mockRestore();
});
