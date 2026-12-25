import { describe, expect, it } from 'vitest';
import type { BoardJob } from '../../src/job-board/job';
import type { Held } from './collect';
import { dueNow } from './due';

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2027-03-01T09:00:00Z');
const JOB: BoardJob = {
  job: '1',
  title: 'Software Engineer',
  places: [],
  countries: [],
  regions: [],
  remote: false,
};

/** Employers whose boards were read some hours ago, with jobs or none, or never. */
const due = (read: Record<string, { hours: number; jobs: number } | undefined>) => {
  const employers = Object.keys(read).map((name) => ({ board: 'ashby' as const, name }));
  const before = new Map<string, Held>(
    Object.entries(read).flatMap(([name, last]) =>
      last === undefined
        ? []
        : [
            [
              `ashby:${name}`,
              {
                readAt: NOW - last.hours * HOUR,
                jobs: Array.from({ length: last.jobs }, () => JOB),
              },
            ],
          ],
    ),
  );
  return dueNow(employers, before, NOW).map(({ name }) => name);
};

describe('dueNow', () => {
  it('asks boards with software jobs every time, and the others once a day', () => {
    expect(
      due({
        northwind: { hours: 4, jobs: 2 },
        harbour: { hours: 19, jobs: 0 },
        brightwater: { hours: 20, jobs: 0 },
      }),
    ).toEqual(['northwind', 'brightwater']);
  });

  it('starts with those that have jobs, each part from the longest unread', () => {
    expect(
      due({
        quiet: { hours: 24, jobs: 0 },
        northwind: { hours: 4, jobs: 1 },
        never: undefined,
        quieter: { hours: 48, jobs: 0 },
        harbour: { hours: 8, jobs: 1 },
      }),
    ).toEqual(['harbour', 'northwind', 'never', 'quieter', 'quiet']);
  });
});
