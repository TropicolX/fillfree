import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sharesOf } from '../../src/job-board/job-asks';
import { partNamed } from '../../src/job-board/places';
import type { Answer, Ask } from './ask';
import { onHimalayas, readHimalayas } from './himalayas';
import { readEntries } from './kept-files';
import { readLeads } from './leads';

/* Made-up jobs, in the shape Himalayas' feed gives them. */

const NOW = Date.parse('2027-03-01T09:00:00Z');
const HOUR = 3_600_000;
const NAMES = new Intl.DisplayNames('en', { type: 'region' });
const DAY = 24 * HOUR;
const linkTo = (company: string, job: string) =>
  `https://himalayas.app/companies/${company}/jobs/${job}?utm_source=api`;

/** A job in the feed, by its name there, with these parts of it otherwise. */
const job = (name: string, over: object = {}) => ({
  title: 'Backend Engineer',
  companyName: 'Northwind Freight',
  description:
    '<h3>Requirements</h3><ul><li>Tidal modelling</li></ul>' +
    '<p>Originally posted on <a href="https://himalayas.app">Himalayas</a></p>',
  locationRestrictions: ['Sweden'],
  pubDate: NOW / 1000 - 3600,
  expiryDate: (NOW + 60 * DAY) / 1000,
  minSalary: null,
  maxSalary: null,
  currency: null,
  salaryPeriod: 'annual',
  applicationLink: linkTo('northwind', name),
  ...over,
});
type InFeed = ReturnType<typeof job>;

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** The feed, a few jobs to a page, each page's place the name of the job it begins with. */
function feedOf(jobs: readonly InFeed[], perPage = 2) {
  const asked: string[] = [];
  const nameOf = (one: InFeed | undefined) =>
    /jobs\/([^?]+)/.exec(one?.applicationLink ?? '')?.[1] ?? null;
  const ask: Ask = (address) => {
    const place = new URL(address).searchParams.get('cursor');
    asked.push(place ?? '');
    const from = place === null ? 0 : jobs.findIndex((one) => nameOf(one) === place);
    const data = {
      jobs: jobs.slice(from, from + perPage),
      nextCursor: nameOf(jobs[from + perPage]),
    };
    return Promise.resolve<Answer>(
      from === -1 ? { kind: 'failed', why: 'HTTP 400' } : { kind: 'answered', data },
    );
  };
  return { ask, asked };
}
const named = (...names: string[]) => names.map((name) => job(name));
/** The jobs the folder has, by name. */
const held = (now = NOW) =>
  onHimalayas(folder, now)
    .flatMap(({ jobs }) => jobs.map((one) => one.job))
    .sort();

describe('a job on Himalayas', () => {
  it('is kept as the board has jobs, by its employer, whatever kind of job it is', async () => {
    const pay = { minSalary: 52_000.5, maxSalary: 61_000, currency: 'EUR' };
    const pilot = job('harbour-pilot_2', { title: 'Harbour Pilot', ...pay });
    await readHimalayas(folder, feedOf([pilot]).ask, NOW);
    const [only, ...more] = onHimalayas(folder, NOW);
    expect(more).toEqual([]);
    expect(only).toMatchObject({
      employer: { board: 'himalayas', name: 'northwind', company: 'Northwind Freight' },
      jobs: [
        {
          job: 'harbour-pilot_2',
          title: 'Harbour Pilot',
          places: ['Sweden'],
          countries: ['SE'],
          regions: [],
          remote: true,
          workplace: 'remote',
          postedAt: NOW - HOUR,
          foundAt: NOW,
          pay: { currency: 'EUR', min: 52_000.5, max: 61_000, per: 'year' },
        },
      ],
    });
    // What its posting asks, less the line the feed ends each one with.
    expect([...sharesOf(only?.jobs[0]?.asks).keys()]).toEqual(['tidal', 'modelling']);
  });

  it('says where its company’s logo is, for as long as it’s a web address', async () => {
    const logo = (companyLogo: unknown, company: string) =>
      job('1', { companyLogo, applicationLink: linkTo(company, '1') });
    const jobs = [
      logo('https://logos.example/northwind', 'northwind'),
      logo('data:image/png;base64,AAAA', 'harbour'),
      logo('', 'brightwater'),
      logo(null, 'tidewater'),
    ];
    await readHimalayas(folder, feedOf(jobs, 4).ask, NOW);
    expect([...readLeads(folder)]).toEqual([
      ['himalayas:northwind', { logo: 'https://logos.example/northwind' }],
    ]);
  });

  it('is open to anywhere where it names no country, and to a part of the world by its countries', async () => {
    const where = async (locationRestrictions: string[]) => {
      await readHimalayas(folder, feedOf([job('1', { locationRestrictions })]).ask, NOW);
      const { countries, regions, places } = onHimalayas(folder, NOW)[0]?.jobs[0] ?? {};
      return { countries, regions, places };
    };
    expect(await where([])).toEqual({ countries: [], regions: ['anywhere'], places: ['Anywhere'] });
    expect(
      await where([...(partNamed('latam') ?? [])].map((code) => NAMES.of(code) ?? '')),
    ).toEqual({
      countries: [],
      regions: ['latam'],
      places: ['Latin America'],
    });
    expect(await where(['Antarctica'])).toEqual({ countries: [], regions: [], places: [] });
  });

  it.each([
    ['monthly', 'month'],
    ['weekly', 'week'],
    ['daily', 'day'],
    ['hourly', 'hour'],
  ])('pays by the span the feed says: %s', async (salaryPeriod, per) => {
    const paid = job('1', { minSalary: 40, currency: 'EUR', salaryPeriod });
    await readHimalayas(folder, feedOf([paid]).ask, NOW);
    expect(onHimalayas(folder, NOW)[0]?.jobs[0]?.pay).toEqual({ currency: 'EUR', min: 40, per });
  });

  it.each([
    ['names no company', { companyName: '' }],
    ['is an employer’s with too long a name', { applicationLink: linkTo('n'.repeat(101), '2') }],
    ['is applied to somewhere else', { applicationLink: 'https://jobs.example/northwind/2' }],
    [
      'has another link than fillfree would make of it',
      { applicationLink: `${linkTo('northwind', '2')}&ref=2` },
    ],
  ])('is left out where it %s', async (_, over) => {
    await readHimalayas(folder, feedOf([job('1'), job('2', over)]).ask, NOW);
    expect(held()).toEqual(['1']);
  });

  it('is gone once it closes, and all of them where the feed hasn’t been read for days', async () => {
    const soon = job('1', { expiryDate: (NOW + HOUR) / 1000 });
    await readHimalayas(folder, feedOf([soon, job('2')]).ask, NOW);
    expect(held(NOW + HOUR - 1)).toEqual(['1', '2']);
    expect(held(NOW + HOUR)).toEqual(['2']);
    expect(held(NOW + 3 * DAY)).toEqual(['2']);
    expect(held(NOW + 3 * DAY + 1)).toEqual([]);
  });

  it('is nowhere where the feed was never read', () => {
    expect(onHimalayas(folder, NOW)).toEqual([]);
  });
});

describe('reading its feed', () => {
  it('takes as many pages as a run may, and goes on from there the next time', async () => {
    const jobs = named('1', '2', '3', '4', '5', '6', '7', '8');
    const first = feedOf(jobs);
    expect(await readHimalayas(folder, first.ask, NOW, 2)).toBe(
      '4 jobs on Himalayas, 0 closed, 2 pages read',
    );
    expect(first.asked).toEqual(['', '3']);

    const second = feedOf(jobs);
    await readHimalayas(folder, second.ask, NOW + HOUR, 2);
    expect(second.asked).toEqual(['', '5']);
    const third = feedOf(jobs);
    expect(await readHimalayas(folder, third.ask, NOW + 2 * HOUR, 4)).toBe(
      '8 jobs on Himalayas, 0 closed, 2 pages read\n  All of it has been read again',
    );
    expect(third.asked).toEqual(['', '7']);
    expect(held()).toHaveLength(8);

    // Then again from the front, each with when it was first read.
    const fourth = feedOf(jobs);
    await readHimalayas(folder, fourth.ask, NOW + 3 * HOUR, 9);
    expect(fourth.asked).toEqual(['', '3', '5', '7']);
    const found = onHimalayas(folder, NOW)[0]?.jobs.map(({ foundAt }) => foundAt);
    const [one, two, three] = [NOW, NOW + HOUR, NOW + 2 * HOUR];
    expect(found?.sort()).toEqual([one, one, one, one, two, two, three, three]);
  });

  it('drops what a walk of all of it didn’t come by, once it’s through', async () => {
    await readHimalayas(folder, feedOf(named('1', '2', '3', '4', '5', '6')).ask, NOW);
    const now = named('1', '2', '3', '5', '6');
    await readHimalayas(folder, feedOf(now).ask, NOW + HOUR, 2);
    expect(held()).toContain('4');
    expect(await readHimalayas(folder, feedOf(now).ask, NOW + 2 * HOUR, 2)).toBe(
      '5 jobs on Himalayas, 1 closed, 2 pages read\n  All of it has been read again',
    );
    expect(held()).toEqual(['1', '2', '3', '5', '6']);
  });

  it('keeps one updated while a walk is under way, which moves to the front', async () => {
    await readHimalayas(folder, feedOf(named('1', '2', '3', '4', '5', '6')).ask, NOW, 2);
    // Past the walk's place then, and in front of it now, with new ones.
    const moved = feedOf(named('8', '7', '6', '1', '2', '3', '4', '5'));
    expect(await readHimalayas(folder, moved.ask, NOW + HOUR)).toContain('8 jobs');
    // Down to half of what was at the front, and then on from where the walk was.
    expect(moved.asked).toEqual(['', '6', '5']);
  });

  it('begins the walk again where it didn’t get down to where it was', async () => {
    await readHimalayas(folder, feedOf(named('1', '2', '3', '4', '5', '6')).ask, NOW, 1);
    const later = named('9', '8', '7', '0', '1', '2', '3', '4', '5', '6');
    await readHimalayas(folder, feedOf(later).ask, NOW + HOUR, 2);
    const next = feedOf(later);
    await readHimalayas(folder, next.ask, NOW + 2 * HOUR, 9);
    expect(next.asked).toEqual(['', '1', '3', '5']);
    expect(held()).toHaveLength(10);
  });

  it.each([
    ['keeps its place where the feed stops answering', 'HTTP 429', ['', '5']],
    ['begins again where its place means nothing now', 'HTTP 400', ['', '3', '5']],
  ])('%s', async (_, why, asked) => {
    const jobs = named('1', '2', '3', '4', '5', '6');
    const { ask } = feedOf(jobs);
    const stops: Ask = (address) =>
      address.endsWith('cursor=5') ? Promise.resolve({ kind: 'failed', why }) : ask(address);
    expect(await readHimalayas(folder, stops, NOW)).toBe(
      `4 jobs on Himalayas, 0 closed, 3 pages read\n  It stopped short: ${why}`,
    );
    const next = feedOf(jobs);
    await readHimalayas(folder, next.ask, NOW + HOUR);
    expect(next.asked).toEqual(asked);
  });

  it('keeps them where the feed ends far too soon', async () => {
    await readHimalayas(folder, feedOf(named('1', '2', '3', '4', '5', '6')).ask, NOW);
    expect(await readHimalayas(folder, feedOf(named('1', '2', '3')).ask, NOW + HOUR)).toBe(
      '6 jobs on Himalayas, 0 closed, 2 pages read\n  It ended early',
    );
    expect(held()).toHaveLength(6);
  });

  it('ends at a page with none', async () => {
    const pages: Record<string, object> = {
      '': { jobs: named('1'), nextCursor: '2' },
      '2': { jobs: [] },
    };
    const ask: Ask = (address) => {
      const place = new URL(address).searchParams.get('cursor') ?? '';
      return Promise.resolve({ kind: 'answered', data: pages[place] });
    };
    expect(await readHimalayas(folder, ask, NOW)).toContain('All of it has been read again');
  });

  it.each<[string, Answer]>([
    ['HTTP 503', { kind: 'failed', why: 'HTTP 503' }],
    ['a page in another shape', { kind: 'answered', data: { jobs: [{ name: 'Engineer' }] } }],
    ['it’s gone', { kind: 'gone' }],
  ])('leaves them as they were where it can’t be read: %s', async (why, answer) => {
    await readHimalayas(folder, feedOf(named('1')).ask, NOW);
    const before = readFileSync(join(folder, 'himalayas.json'), 'utf8');
    expect(await readHimalayas(folder, () => Promise.resolve(answer), NOW + HOUR)).toBe(
      `Himalayas’ feed couldn’t be read: ${why}`,
    );
    expect(readFileSync(join(folder, 'himalayas.json'), 'utf8')).toBe(before);
  });

  it('go on from the one file an earlier version kept them all in', async () => {
    await readHimalayas(folder, feedOf(named('1')).ask, NOW);
    const [at, there] = [join(folder, 'himalayas.json'), join(folder, 'himalayas-jobs')];
    const jobs = Object.fromEntries(readEntries(there));
    const feed = JSON.parse(readFileSync(at, 'utf8')) as object;
    writeFileSync(at, JSON.stringify({ ...feed, jobs }));
    rmSync(there, { recursive: true });
    const [employer] = onHimalayas(folder, NOW);
    expect(employer?.jobs).toHaveLength(1);
    await readHimalayas(folder, feedOf(named('2')).ask, NOW + HOUR);
    expect(onHimalayas(folder, NOW + HOUR).flatMap((one) => one.jobs)).toHaveLength(2);
    expect(JSON.parse(readFileSync(at, 'utf8'))).not.toHaveProperty('jobs');
  });

  it('is an error where what’s kept can’t be read, as going on would lose it', async () => {
    writeFileSync(join(folder, 'himalayas.json'), '{"jobs":');
    await expect(readHimalayas(folder, feedOf(named('1')).ask, NOW)).rejects.toThrow(SyntaxError);
  });
});
