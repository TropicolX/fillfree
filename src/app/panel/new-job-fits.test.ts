import { afterAll, afterEach, describe, expect, it } from 'vitest';
import type { PostingAsks } from '../../jobs/fit/asks';
import type { KeptPosting } from '../../jobs/postings';
import { type LogLevel, setLogSink } from '../../lib/logger';
import type { FitInUse } from '../feed/fit-scores';
import { newJobFits } from './new-job-fits';
import type { NewJob } from './new-jobs';

/* The new jobs' fits, over stand-in postings and a stand-in fit. */

const job = (id: string, title = 'Fleet Planner'): NewJob => ({
  id,
  title,
  company: 'Harbour Ferries',
  place: 'Ystad, Sweden',
});

const posting = (jobId: string, stamp: string, ...lines: string[]): KeptPosting => ({
  jobId,
  from: `lever|harbour-ferries/${jobId}`,
  stamp: stamp.repeat(64),
  parts: [{ headings: ['Requirements'], lines }],
});

/** Ten points for each of a posting's terms, and every posting measured, as first measured. */
function fit(points = 10) {
  const measured: PostingAsks[] = [];
  const of: FitInUse['of'] = (asks) => {
    measured.push(asks);
    return { score: points * asks.terms.length, fits: [], gaps: [], words: [] };
  };
  return { of, measured };
}

let logged: { level: LogLevel; message: string }[] = [];
const restoreLog = setLogSink((level, message) => {
  logged.push({ level, message });
});
afterEach(() => {
  logged = [];
});
afterAll(restoreLog);

describe('the new jobs’ fits', () => {
  it('gives each job with a posting its score, reading the postings in one go', async () => {
    const asked: string[][] = [];
    const fits = newJobFits({
      fitInUse: () => Promise.resolve(fit()),
      postingsOf: (ids) => {
        asked.push([...ids]);
        return Promise.resolve([
          posting('a', '1', 'Tidal modelling', 'Sonar mapping'),
          undefined,
          { ...posting('c', '1'), parts: [] },
        ]);
      },
    });
    expect(await fits([job('a'), job('b'), job('c')])).toEqual(new Map([['a', 20]]));
    expect(asked).toEqual([['a', 'b', 'c']]);
  });

  it('works out what a posting asks again only as it or its job changes, the fit each time', async () => {
    const kept = new Map([['a', posting('a', '1', 'Tidal modelling')]]);
    let now = fit();
    const fits = newJobFits({
      fitInUse: () => Promise.resolve(now),
      postingsOf: (ids) => Promise.resolve(ids.map((id) => kept.get(id))),
    });
    await fits([job('a')]);
    // Another profile: the same reading, measured against it.
    const [first] = now.measured;
    now = fit(30);
    expect(await fits([job('a')])).toEqual(new Map([['a', 30]]));
    expect(now.measured[0]).toBe(first);
    // Its posting reworded, then its title.
    kept.set('a', posting('a', '2', 'Tidal modelling', 'Sonar mapping'));
    expect(await fits([job('a')])).toEqual(new Map([['a', 60]]));
    expect(now.measured[1]?.title).toEqual(['fleet', 'planner']);
    await fits([job('a', 'Deck Officer')]);
    expect(now.measured[2]?.title).toEqual(['deck', 'officer']);
  });

  it('gives none with no profile to measure, and reads nothing with no job', async () => {
    let read = 0;
    const fits = newJobFits({
      fitInUse: () => {
        read += 1;
        return Promise.resolve(undefined);
      },
      postingsOf: () => Promise.resolve([posting('a', '1', 'Tidal modelling')]),
    });
    expect(await fits([])).toBeUndefined();
    expect(read).toBe(0);
    expect(await fits([job('a')])).toBeUndefined();
  });

  it('leaves the one that can’t be measured without a score, and says so in the log', async () => {
    const { of } = fit();
    const fits = newJobFits({
      fitInUse: () =>
        Promise.resolve({
          of: (asks: PostingAsks) => {
            if (asks.title.includes('deck')) throw new Error('Not this one.');
            return of(asks);
          },
        }),
      postingsOf: (ids) => Promise.resolve(ids.map((id) => posting(id, '1', 'Tidal modelling'))),
    });
    expect(await fits([job('a', 'Deck Officer'), job('b')])).toEqual(new Map([['b', 10]]));
    expect(logged).toEqual([
      { level: 'warn', message: 'Side panel: a new job’s fit wasn’t worked out' },
    ]);
  });
});
