import { describe, expect, it, vi } from 'vitest';
import type { Answer, Ask } from './ask';
import type { BoardJob } from '../../src/job-board/job';
import type { Held } from './collect';
import { stillKnown, withNames, type Known } from './known';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const NORTHWIND: Known = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' };
const KEY = 'ashby:northwind';
const HELD = new Map<string, Held>([[KEY, { readAt: NOW - DAY, jobs: [] }]]);
const NONE = new Map<string, Held>();

const answered = { gone: [], failed: new Map<string, string>() };
const gone = { gone: [KEY], failed: new Map<string, string>() };
const failed = { gone: [], failed: new Map([[KEY, 'HTTP 503']]) };

describe('stillKnown', () => {
  it('takes out an employer whose board was never there', () => {
    const harbour: Known = { board: 'ashby', name: 'harbour' };
    expect(stillKnown([NORTHWIND, harbour], gone, NONE, NOW)).toEqual([harbour]);
  });

  it('asks for one whose board was there for a month more, then takes it out', () => {
    const [once] = stillKnown([NORTHWIND], gone, HELD, NOW);
    expect(once).toEqual({ ...NORTHWIND, goneSince: NOW });

    // Nothing is held of it from then on.
    const known = once === undefined ? [] : [once];
    expect(stillKnown(known, gone, NONE, NOW + 30 * DAY)).toEqual(known);
    expect(stillKnown(known, gone, NONE, NOW + 31 * DAY)).toEqual([]);
  });

  it('keeps one whose board is back, and says no more of its going', () => {
    expect(stillKnown([{ ...NORTHWIND, goneSince: NOW - DAY }], answered, NONE, NOW)).toEqual([
      NORTHWIND,
    ]);
  });

  it('keeps one whose board couldn’t be read as it was', () => {
    const going = { ...NORTHWIND, goneSince: NOW - DAY };
    expect(stillKnown([going], failed, NONE, NOW)).toEqual([going]);
    expect(stillKnown([NORTHWIND], failed, NONE, NOW)).toEqual([NORTHWIND]);
  });
});

describe('withNames', () => {
  const UNNAMED: Known = { board: 'ashby', name: 'northwind' };
  const JOB: BoardJob = {
    job: '1',
    title: 'Software Engineer',
    places: ['Ystad, Sweden'],
    countries: ['SE'],
    regions: [],
    remote: false,
  };
  const holding = (...jobs: BoardJob[]) => new Map<string, Held>([[KEY, { readAt: NOW, jobs }]]);
  const SAYS_NONE = new Map<string, string>();
  const page = (answer: Answer) => vi.fn<Ask>(() => Promise.resolve(answer));
  const TITLED: Answer = { kind: 'answered', data: '<title>Northwind Freight Jobs</title>' };

  it('asks an employer’s page for its name once, where it has jobs to show', async () => {
    const ask = page(TITLED);
    const named = await withNames([UNNAMED], { held: holding(JOB), companies: SAYS_NONE }, ask);
    expect(named).toEqual([NORTHWIND]);
    expect(ask).toHaveBeenCalledExactlyOnceWith('https://jobs.ashbyhq.com/northwind', 'page');

    expect(await withNames(named, { held: holding(JOB), companies: SAYS_NONE }, ask)).toEqual([
      NORTHWIND,
    ]);
    expect(await withNames([UNNAMED], { held: holding(), companies: SAYS_NONE }, ask)).toEqual([
      UNNAMED,
    ]);
    expect(await withNames([UNNAMED], { held: NONE, companies: SAYS_NONE }, ask)).toEqual([
      UNNAMED,
    ]);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('goes by what a list says now over what was known', async () => {
    const ask = page(TITLED);
    const companies = new Map([[KEY, 'Northwind Air']]);
    const named = await withNames([NORTHWIND], { held: holding(JOB), companies }, ask);
    expect(named).toEqual([{ ...NORTHWIND, company: 'Northwind Air' }]);
    expect(ask).not.toHaveBeenCalled();
  });

  it.each<Answer>([
    { kind: 'gone' },
    { kind: 'failed', why: 'HTTP 503' },
    { kind: 'answered', data: '<title>Jobs</title>' },
  ])('leaves it unnamed where its page doesn’t say, to be asked again: %j', async (answer) => {
    const collected = { held: holding(JOB), companies: SAYS_NONE };
    expect(await withNames([UNNAMED], collected, page(answer))).toEqual([UNNAMED]);
  });

  it('asks nothing of a board that has no such page', async () => {
    const harbour: Known = { board: 'greenhouse', name: 'harbour' };
    const held = new Map<string, Held>([['greenhouse:harbour', { readAt: NOW, jobs: [JOB] }]]);
    const ask = page(TITLED);
    expect(await withNames([harbour], { held, companies: SAYS_NONE }, ask)).toEqual([harbour]);
    expect(ask).not.toHaveBeenCalled();
  });
});
