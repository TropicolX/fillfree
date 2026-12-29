import { describe, expect, it } from 'vitest';
import type { AllOf } from '../../job-board/job-list';
import type { Opening } from '../../job-board/list-as-left';
import type { AskedJobs, ReadOf } from './asked-jobs';
import type { FitInUse } from './fit-scores';
import { listAhead } from './list-ahead';
import type { ReadAs } from './read-jobs';

/* The Jobs page's list, ready before the page first opens. */

const FIT: FitInUse = { of: () => undefined };
const ROWS = { at: { page: 1, pages: 1, from: 0, to: 0 }, found: 3, fresh: 0, elsewhere: 0 };

/** Has it made ready, of jobs with this known of them, and gives what was asked and kept. */
async function ready({
  known = {},
  all = {},
  fit = FIT,
}: {
  known?: Partial<ReadOf>;
  all?: Partial<AllOf>;
  fit?: FitInUse | undefined;
} = {}) {
  const asked: unknown[] = [];
  const kept: [FitInUse | undefined, Opening][] = [];
  const read = { coming: [], here: 32, ...known } as unknown as ReadOf;
  const jobs = {
    read,
    workOut: () => {
      asked.push('workOut');
      return Promise.resolve();
    },
    all: () => {
      asked.push('all');
      return Promise.resolve({ count: 3, tally: { scored: 3, strong: 1 }, ...all });
    },
    page: (what: unknown) => {
      asked.push(what);
      return Promise.resolve(ROWS);
    },
  } as unknown as AskedJobs;
  await listAhead({
    read: (as: ReadAs) => {
      asked.push(as);
      return Promise.resolve(jobs);
    },
    asLeft: {
      keep: (fit, opening) => {
        kept.push([fit, opening]);
        return Promise.resolve();
      },
    },
    seenAt: () => Promise.resolve(5),
    fitAgainst: () => Promise.resolve(fit),
  });
  return { asked, kept, read };
}

const FIRST = { search: {}, page: 1, size: 25, sent: new Set() };

describe('the list made ready', () => {
  it('is its first page as it opens, once every fit is worked out', async () => {
    const { asked, kept, read } = await ready();
    expect(asked).toEqual([{ since: 5, fit: FIT }, 'workOut', 'all', { ...FIRST, order: 'fit' }]);
    const all = { count: 3, tally: { scored: 3, strong: 1 } };
    expect(kept).toEqual([[FIT, { known: read, all, page: ROWS, order: 'fit' }]]);
  });

  it('is the newest first where none fits well', async () => {
    const { asked, kept } = await ready({ all: { tally: { scored: 3, strong: 0 } } });
    expect(asked.at(-1)).toEqual({ ...FIRST, order: 'newest' });
    expect(kept[0]?.[1].order).toBe('newest');
  });

  it('isn’t kept while jobs or fits are to come, nor where there are none', async () => {
    const all = await Promise.all([
      ready({ known: { coming: ['NO'] } }),
      ready({ known: { lacksFits: true } }),
      ready({ all: { count: 0 } }),
    ]);
    expect(all.flatMap(({ kept }) => kept)).toEqual([]);
  });
});
