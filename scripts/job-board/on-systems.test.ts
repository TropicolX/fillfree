import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { drawnFrom } from '../../src/boards/work-at-a-startup.fixture';
import { frontOf, LEFT, listOf, OFFLINE, type MadeUp } from './applitrack.fixture';
import { GIVEN_UP, OUT_OF_TIME, type Answer, type Ask } from './ask';
import { writeEntries } from './kept-files';
import { writeOnSystems } from './known';
import { onSystems, readSystems, websitesOnSystems } from './on-systems';

/* Made-up employers on BambooHR (`bamboohr.ts`), and on JazzHR, which lists all of theirs. */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2027-03-01T09:00:00Z');
const NORTHWIND = 'northwind.bamboohr.com';
const HARBOUR = 'harbour-ferries.bamboohr.com';
const KELPLINE = 'kelpline.applytojob.com';
/** Where the startups on Work at a Startup are found from (`work-at-a-startup.ts`). */
const STARTUPS = 'https://www.workatastartup.com/';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'job-board-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** An employer there: its jobs' titles, by their IDs, and what it's called. */
interface There {
  jobs: Record<string, string>;
  name?: string;
}
const where = { location: { city: 'Ystad', state: null, addressCountry: 'Sweden' } };

/** The system with these employers on it, and what was asked of it, without the domain. */
function system(all: Record<string, There | Answer>, refusing: readonly string[] = []) {
  writeFileSync(join(folder, 'on-systems.json'), JSON.stringify(Object.keys(all)));
  const asked: string[] = [];
  const answered = (data: unknown): Answer => ({ kind: 'answered', data });
  const answerTo = (address: string): Answer => {
    const { hostname, pathname } = new URL(address);
    const there = all[hostname];
    if (there === undefined || refusing.some((one) => address.endsWith(one))) {
      return { kind: 'failed', why: 'HTTP 503' };
    }
    if ('kind' in there) return there;
    if (pathname === '/careers/company-info') return answered({ result: { name: there.name } });
    if (pathname === '/careers/list') {
      const jobs = Object.entries(there.jobs);
      return answered({
        result: jobs.map(([id, title]) => ({ id, jobOpeningName: title, ...where })),
      });
    }
    const title = there.jobs[pathname.split('/')[2] ?? ''];
    if (title === undefined) return { kind: 'gone' };
    const description = '<h3>Requirements</h3><ul><li>5 years of Kotlin</li></ul>';
    const jobOpening = { jobOpeningName: title, jobOpeningStatus: 'Open', description, ...where };
    return answered({ result: { jobOpening } });
  };
  const ask: Ask = (address) => {
    if (address.startsWith('https://app.jazz.co/')) {
      const list = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>';
      return Promise.resolve(answered(list));
    }
    if (address === STARTUPS) return Promise.resolve(answered(''));
    asked.push(address.replace('https://', '').replace('.bamboohr.com/careers', ''));
    return Promise.resolve(answerTo(address));
  };
  return { ask, asked };
}
const northwind = (jobs: Record<string, string>) => ({ jobs, name: 'Northwind Freight' });
/** The jobs a folder has at a time, by their employers, and whether some are still to be read. */
const held = (now = NOW) =>
  onSystems(folder, now).map(({ employer, jobs, isWhole }) => [
    employer.name,
    ...jobs.map(({ job, title }) => `${job} ${title}`),
    ...(isWhole ? [] : ['and more']),
  ]);

describe('reading sites on job systems', () => {
  it('has each job as one on its employer’s own site, with what its posting asks', async () => {
    const { ask, asked } = system({ [NORTHWIND]: northwind({ 65: 'Harbour Pilot' }) });
    expect(await readSystems(folder, ask, NOW)).toBe(
      '1 jobs on 1 sites on job systems, of 1: 1 of the 1 due read\n' +
        '  0 are gone, and 0 have postings still to be read; 0 postings have no job in them\n' +
        '  0 are recruitment agencies’, whose 0 jobs are left out',
    );
    expect(asked).toEqual(['northwind/list', 'northwind/company-info', 'northwind/65/detail']);
    expect(onSystems(folder, NOW)).toMatchObject([
      {
        employer: { board: 'careers', name: NORTHWIND, company: 'Northwind Freight' },
        jobs: [
          {
            job: 'careers/65',
            title: 'Harbour Pilot',
            places: ['Ystad, Sweden'],
            countries: ['SE'],
            foundAt: NOW,
            asks: { years: 5, words: '48 kotlin' },
          },
        ],
      },
    ]);
  });

  it('asks for a posting once, and for what’s new or says something else', async () => {
    const jobs = { 65: 'Harbour Pilot', 66: 'Night Cook', 67: 'Diver' };
    await readSystems(folder, system({ [NORTHWIND]: northwind(jobs) }).ask, NOW);
    const now = { 65: 'Harbour Pilot', 66: 'Night Cook (Ystad)', 68: 'Purser' };
    const later = system({ [NORTHWIND]: northwind(now) });
    await readSystems(folder, later.ask, NOW + DAY);
    expect(later.asked).toEqual(['northwind/list', 'northwind/66/detail', 'northwind/68/detail']);
    expect(held(NOW + DAY)).toEqual([
      [NORTHWIND, 'careers/65 Harbour Pilot', 'careers/66 Night Cook (Ystad)', 'careers/68 Purser'],
    ]);
    const kept = onSystems(folder, NOW + DAY).flatMap((each) => each.jobs);
    expect(kept.map(({ foundAt }) => foundAt)).toEqual([NOW, NOW, NOW + DAY]);
  });

  it('reads one again after a month, whatever its list says', async () => {
    const all = { [NORTHWIND]: northwind({ 65: 'Harbour Pilot' }) };
    await readSystems(folder, system(all).ask, NOW);
    const later = system(all);
    await readSystems(folder, later.ask, NOW + 29 * DAY);
    expect(later.asked).toEqual(['northwind/list']);
    await readSystems(folder, later.ask, NOW + 30 * DAY);
    expect(later.asked).toEqual(['northwind/list', 'northwind/list', 'northwind/65/detail']);
  });

  it('goes on saying when a job was posted once its posting doesn’t', async () => {
    const { ask } = system({ [NORTHWIND]: northwind({ 65: 'Harbour Pilot' }) });
    const dated =
      (datePosted: string): Ask =>
      async (address) => {
        const answer = await ask(address);
        if (answer.kind !== 'answered' || !address.endsWith('/detail')) return answer;
        const { result } = answer.data as { result: { jobOpening: object } };
        const jobOpening = { ...result.jobOpening, datePosted };
        return { kind: 'answered', data: { result: { jobOpening } } };
      };
    const postedAt = async (asking: Ask, now: number) => {
      await readSystems(folder, asking, now);
      return onSystems(folder, now)[0]?.jobs[0]?.postedAt;
    };
    expect(await postedAt(dated('2027-02-10'), NOW)).toBe(Date.parse('2027-02-10'));
    expect(await postedAt(ask, NOW + 30 * DAY)).toBe(Date.parse('2027-02-10'));
    // Posted again.
    expect(await postedAt(dated('2027-04-20'), NOW + 60 * DAY)).toBe(Date.parse('2027-04-20'));
  });

  it('takes one that’s new on a site as posted when it’s found, where nothing says when it was', async () => {
    const reads = async (jobs: Record<string, string>, now: number, refusing: string[] = []) => {
      await readSystems(folder, system({ [NORTHWIND]: northwind(jobs) }, refusing).ask, now);
      const kept = onSystems(folder, now).flatMap((each) => each.jobs);
      return kept.map(({ title, postedAt }) => [title, postedAt && (postedAt - NOW) / DAY]);
    };
    const pilot = { 65: 'Harbour Pilot' };
    // The first time, any could have been there for long.
    expect(await reads(pilot, NOW)).toEqual([['Harbour Pilot', undefined]]);
    const both = { ...pilot, 66: 'Night Cook' };
    const found = [
      ['Harbour Pilot', undefined],
      ['Night Cook', 1],
    ];
    expect(await reads(both, NOW + DAY)).toEqual(found);
    // It stays so once it's read again, a month later, and so does one that was there before.
    expect(await reads(both, NOW + 29 * DAY)).toEqual(found);
    expect(await reads(both, NOW + 31 * DAY)).toEqual(found);
    // Nor one that could have come at any time since: it's long since the site was read.
    const three = { ...both, 67: 'Diver' };
    expect(await reads(three, NOW + 35 * DAY)).toEqual([...found, ['Diver', undefined]]);
    // Or it was there the last time, and couldn't be read.
    const four = { ...three, 68: 'Purser' };
    expect(await reads(four, NOW + 36 * DAY, ['/68/detail'])).toHaveLength(3);
    expect((await reads(four, NOW + 37 * DAY)).at(-1)).toEqual(['Purser', undefined]);
    // The first since it had none, though a site with no jobs is left for longer.
    expect(await reads({}, NOW + 38 * DAY)).toEqual([]);
    expect(await reads(pilot, NOW + 40 * DAY)).toEqual([]);
    expect(await reads(pilot, NOW + 41 * DAY)).toEqual([['Harbour Pilot', 41]]);
  });

  it('keeps a job whose posting can’t be read now as it was, and asks for it in the next run', async () => {
    await readSystems(folder, system({ [NORTHWIND]: northwind({ 65: 'Diver' }) }).ask, NOW);
    const all = { [NORTHWIND]: northwind({ 65: 'Night Diver', 66: 'Purser' }) };
    const said = await readSystems(folder, system(all, ['/detail']).ask, NOW + DAY);
    expect(said).toContain('1 have postings still to be read');
    expect(held(NOW + DAY)).toEqual([[NORTHWIND, 'careers/65 Diver', 'and more']]);
    // It isn't left for as long as one that was read whole.
    await readSystems(folder, system(all).ask, NOW + DAY + HOUR);
    expect(held(NOW + DAY + HOUR)).toEqual([
      [NORTHWIND, 'careers/65 Night Diver', 'careers/66 Purser'],
    ]);
  });

  it('asks a site for so many postings a run, and for the rest in the next', async () => {
    const jobs = Object.fromEntries(
      Array.from({ length: 201 }, (_, at) => [String(at + 1), `Deckhand ${String(at + 1)}`]),
    );
    const { ask, asked } = system({ [NORTHWIND]: northwind(jobs) });
    await readSystems(folder, ask, NOW);
    expect(asked.filter((one) => one.endsWith('/detail'))).toHaveLength(200);
    expect(onSystems(folder, NOW)[0]?.jobs).toHaveLength(200);
    await readSystems(folder, ask, NOW + HOUR);
    expect(asked.at(-1)).toBe('northwind/201/detail');
    expect(onSystems(folder, NOW + HOUR)[0]?.jobs).toHaveLength(201);
  });

  it('reads those with jobs twice a day, those with none every few days, and gone ones seldom', async () => {
    const { ask, asked } = system({
      [HARBOUR]: { jobs: {}, name: 'Harbour Ferries' },
      'gone.bamboohr.com': { kind: 'gone' },
      [NORTHWIND]: northwind({ 65: 'Diver' }),
    });
    const askedAt = async (now: number) => {
      asked.length = 0;
      await readSystems(folder, ask, now);
      return asked.filter((one) => one.endsWith('/list')).map((one) => one.split('/')[0]);
    };
    expect(await askedAt(NOW)).toEqual(['harbour-ferries', 'gone', 'northwind']);
    // Nobody's asked what one with no jobs is called.
    expect(asked).not.toContain('harbour-ferries/company-info');
    expect(await askedAt(NOW + 9 * HOUR)).toEqual([]);
    expect(await askedAt(NOW + 10 * HOUR)).toEqual(['northwind']);
    // Those with jobs come first, then the one it's longest since.
    expect(await askedAt(NOW + 3 * DAY)).toEqual(['northwind', 'harbour-ferries']);
    expect(await askedAt(NOW + 60 * DAY)).toEqual(['northwind', 'gone', 'harbour-ferries']);
  });

  it('has no jobs of one that’s gone, and keeps those of one that can’t be read for a few days', async () => {
    const all = { [NORTHWIND]: northwind({ 65: 'Diver' }), [HARBOUR]: { jobs: { 7: 'Cook' } } };
    await readSystems(folder, system(all).ask, NOW);
    const later = system({
      [NORTHWIND]: { kind: 'gone' },
      [HARBOUR]: { kind: 'answered', data: 'a page' },
    });
    const said = await readSystems(folder, later.ask, NOW + DAY);
    expect(said).toContain('  1 are gone, and 0 have');
    expect(said).toContain(`  a list in another shape: 1, such as ${HARBOUR}`);
    expect(held(NOW + DAY)).toEqual([[HARBOUR, 'careers/7 Cook']]);
    expect(held(NOW + 3 * DAY)).toEqual([[HARBOUR, 'careers/7 Cook']]);
    expect(held(NOW + 3 * DAY + 1)).toEqual([[HARBOUR, 'and more']]);
  });

  it('says whose jobs are all read: not where a posting says nothing, nor of one not read yet', async () => {
    const all = {
      [HARBOUR]: { jobs: {} },
      [NORTHWIND]: northwind({ 65: 'Diver' }),
      'gone.bamboohr.com': { kind: 'gone' as const },
    };
    // Its one posting can't be read yet, and then has no job in it that can be shown.
    await readSystems(folder, system(all, ['/65/detail']).ask, NOW);
    expect(held()).toEqual([[NORTHWIND, 'and more'], [HARBOUR]]);
    const { ask } = system(all);
    const closing: Ask = (address, type) =>
      address.endsWith('/65/detail') ? Promise.resolve({ kind: 'gone' }) : ask(address, type);
    await readSystems(folder, closing, NOW + 1);
    expect(held()).toEqual([[NORTHWIND, 'and more'], [HARBOUR]]);
    expect(onSystems(folder, NOW)[1]?.employer.company).toBe('Harbour Ferries');
    // One found since is there by its address's name, until it's read.
    writeOnSystems(folder, [HARBOUR, 'fjordvik.bamboohr.com']);
    expect(held(NOW + 1)).toEqual([
      ...[[NORTHWIND, 'and more'], [HARBOUR]],
      ['fjordvik.bamboohr.com', 'and more'],
    ]);
    expect(onSystems(folder, NOW + 1)[2]?.employer.company).toBe('Fjordvik');
    // The one with a posting was asked what it's called.
    expect(onSystems(folder, NOW + 1).map(({ isNamed }) => isNamed)).toEqual([true, false, false]);
  });

  it.each([OUT_OF_TIME, GIVEN_UP])(
    'leaves one that wasn’t asked as due as it was: %s',
    async (why) => {
      await readSystems(folder, system({ [NORTHWIND]: { kind: 'failed', why } }).ask, NOW);
      const { ask, asked } = system({ [NORTHWIND]: northwind({ 65: 'Diver' }) });
      await readSystems(folder, ask, NOW + 1);
      expect(asked).toContain('northwind/list');
    },
  );

  it('asks a site for nothing else where its robots.txt keeps programs out', async () => {
    const sites = ['harbour.pinpointhq.com', 'pilots.pinpointhq.com'];
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify(sites));
    const asked: string[] = [];
    const ask: Ask = (address) => {
      const { hostname, pathname } = new URL(address);
      if (hostname.endsWith('.pinpointhq.com'))
        asked.push(`${hostname.split('.', 1).join()}${pathname}`);
      const robots = `User-Agent: *\nDisallow: ${hostname.startsWith('harbour') ? '/' : '/admin'}`;
      const data = pathname === '/robots.txt' ? robots : { data: [] };
      return Promise.resolve({ kind: 'answered', data });
    };
    const said = await readSystems(folder, ask, NOW);
    expect(said).toContain(`  its robots.txt keeps programs out: 1, such as ${String(sites[0])}`);
    expect(asked.toSorted()).toEqual([
      'harbour/robots.txt',
      'pilots/postings.json',
      'pilots/robots.txt',
    ]);
    asked.length = 0;
    // What they said is kept for the next run.
    await readSystems(folder, ask, NOW + 4 * DAY);
    expect(asked).toEqual(['pilots/postings.json']);
  });

  describe('with a list in pages', () => {
    const SITE = 'northwind.careerplug.com';
    const from = (first: number, length: number) => Array.from({ length }, (_, i) => first + i);
    /** Reads a site whose pages have jobs with these IDs: what it asked for, and what came of it. */
    const read = async (pages: readonly (readonly number[] | Answer)[], now = NOW) => {
      writeFileSync(join(folder, 'on-systems.json'), JSON.stringify([SITE]));
      const asked: (string | undefined)[] = [];
      const ask: Ask = (address, what) => {
        const { hostname, pathname, search } = new URL(address);
        if (hostname !== SITE) return Promise.resolve({ kind: 'failed', why: 'HTTP 503' });
        asked.push(what, `${pathname}${search}`);
        const some = pages[Number(new URLSearchParams(search).get('page') ?? 1) - 1] ?? [];
        if ('kind' in some) return Promise.resolve(some);
        const itemListElement = some.map((id) => ({
          item: {
            '@type': 'JobPosting',
            title: `Deckhand ${String(id)}`,
            description: '',
            identifier: { value: String(id) },
            hiringOrganization: { name: 'Northwind Freight, LLC' },
          },
        }));
        const data = `<body class="microsite"><script type="application/ld+json">${JSON.stringify({ itemListElement })}</script>`;
        return Promise.resolve({ kind: 'answered', data });
      };
      const said = await readSystems(folder, ask, now);
      const [on] = onSystems(folder, now);
      return { asked, said, company: on?.employer.company, jobs: on?.jobs.map(({ job }) => job) };
    };

    it('reads each, until one that isn’t full', async () => {
      const { asked, company, jobs } = await read([from(1, 30), from(31, 30), [61, 62]]);
      expect(asked).toEqual(['page', '/account', 'page', '/jobs?page=2', 'page', '/jobs?page=3']);
      expect(jobs).toEqual(from(1, 62).map((id) => `jobs/${String(id)}`));
      expect(company).toBe('Northwind Freight, LLC');
      expect((await read([from(1, 29), [30]], NOW + DAY)).jobs).toHaveLength(29);
    });

    it('stops at a page with nothing new, as where they’re all the same', async () => {
      const { asked, jobs } = await read([from(1, 30), from(1, 30), from(31, 30)]);
      expect(asked).toHaveLength(4);
      expect(jobs).toHaveLength(30);
      expect((await read([from(1, 30)], NOW + DAY)).jobs).toHaveLength(30);
    });

    it('keeps what it had where a page can’t be read', async () => {
      await read([from(1, 30), [31]]);
      const down: Answer = { kind: 'failed', why: 'HTTP 503' };
      const { said, jobs } = await read([from(1, 30), down], NOW + DAY);
      expect(said).toContain(`  HTTP 503: 1, such as ${SITE}`);
      expect(jobs).toHaveLength(31);
      const other: Answer = { kind: 'answered', data: '<body class="login">' };
      const after = await read([from(1, 30), other], NOW + 2 * DAY);
      expect(after.said).toContain(`  a list in another shape: 1, such as ${SITE}`);
      expect(after.jobs).toHaveLength(31);
      const { said: why, jobs: still } = await read([from(1, 30), { kind: 'gone' }], NOW + 3 * DAY);
      expect(why).toContain(`  a page of its list is gone: 1, such as ${SITE}`);
      expect(still).toHaveLength(31);
      expect(await read([{ kind: 'gone' }], NOW + 4 * DAY)).toMatchObject({ jobs: undefined });
    });
  });

  it('says why sites couldn’t be read, and doesn’t count them as read', async () => {
    const down: Answer = { kind: 'failed', why: 'HTTP 503' };
    const all = { [NORTHWIND]: down, [HARBOUR]: down, 'kelpline.bamboohr.com': northwind({}) };
    const said = await readSystems(folder, system(all).ask, NOW);
    expect(said).toContain('of 3: 1 of the 3 due read');
    expect(said).toContain(`  HTTP 503: 2, such as ${NORTHWIND}, ${HARBOUR}`);
  });

  it('calls an employer by its address until it says its name, and asks again', async () => {
    const jobs = { 7: 'Cook' };
    await readSystems(folder, system({ [HARBOUR]: { jobs } }).ask, NOW);
    expect(onSystems(folder, NOW)[0]?.employer.company).toBe('Harbour Ferries');
    const named = system({ [HARBOUR]: { jobs, name: 'Harbour Ferries AB' } });
    await readSystems(folder, named.ask, NOW + DAY);
    expect(onSystems(folder, NOW + DAY)[0]?.employer.company).toBe('Harbour Ferries AB');
    await readSystems(folder, named.ask, NOW + 2 * DAY);
    expect(named.asked.filter((one) => one.endsWith('company-info'))).toHaveLength(1);
  });

  it('has the jobs of one whose name can’t be read all the same', async () => {
    const { ask } = system({ [HARBOUR]: { jobs: { 7: 'Cook' } } }, ['company-info']);
    await readSystems(folder, ask, NOW);
    expect(onSystems(folder, NOW)[0]).toMatchObject({
      employer: { company: 'Harbour Ferries' },
      jobs: [{ title: 'Cook' }],
    });
  });

  it('goes on past a job it can’t show, and doesn’t ask for it again', async () => {
    const { ask, asked } = system({ [NORTHWIND]: northwind({ 65: 'Diver', 66: 'Purser' }) });
    const closing: Ask = async (address) =>
      address.endsWith('/66/detail') ? { kind: 'gone' } : ask(address);
    expect(await readSystems(folder, closing, NOW)).toContain('; 1 postings have no job in them');
    expect(held()).toEqual([[NORTHWIND, 'careers/65 Diver', 'and more']]);
    asked.length = 0;
    await readSystems(folder, ask, NOW + DAY);
    expect(asked).toEqual(['northwind/list']);
  });

  it('has each job of a group’s site under the company its posting says', () => {
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify([NORTHWIND]));
    const kept = (title: string, company?: string) => ({
      said: '',
      readAt: NOW,
      job: { job: title, title, places: [], countries: [], regions: [], remote: false },
      ...(company !== undefined && { company }),
    });
    const jobs = {
      1: kept('Diver', 'Northwind Air'),
      2: kept('Purser'),
      3: kept('Cook', 'Northwind Air'),
    };
    const site = { readAt: NOW, triedAt: NOW, company: 'Northwind Group', jobs };
    writeEntries(join(folder, 'systems'), [[NORTHWIND, site]]);
    const by = (now: number) =>
      onSystems(folder, now).map(({ employer: { name, company }, jobs, isNamed, isWhole }) => [
        ...[name, company, isNamed, isWhole],
        ...jobs.map(({ title }) => title),
      ]);
    expect(by(NOW)).toEqual([
      [NORTHWIND, 'Northwind Air', true, true, 'Diver', 'Cook'],
      [NORTHWIND, 'Northwind Group', true, true, 'Purser'],
    ]);
    // Once it's been unread for days, neither's jobs are known, so neither has nothing open.
    expect(by(NOW + 30 * DAY)).toEqual([
      [NORTHWIND, 'Northwind Air', true, false],
      [NORTHWIND, 'Northwind Group', true, false],
    ]);
  });

  it('leaves out an agency’s site, by its name or by whom its postings are for', async () => {
    const [ours, theirs] = ['<p>Our client in Ystad needs a diver.</p>', '<p>Join our crew.</p>'];
    const on = async (name: string, words: (string | undefined)[], host = NORTHWIND) => {
      writeOnSystems(folder, [host]);
      const jobs = words.map((description, at) => ({ id: String(at), description }));
      const ask: Ask = (address) => {
        const { pathname } = new URL(address);
        const [, , id] = pathname.split('/');
        const title = { jobOpeningName: 'Diver', ...where };
        const posting = jobs.find((one) => one.id === id);
        if (posting !== undefined && posting.description === undefined) {
          return Promise.resolve({ kind: 'gone' });
        }
        const result =
          posting !== undefined
            ? { jobOpening: { ...title, jobOpeningStatus: 'Open', ...posting } }
            : id === 'list'
              ? jobs.map((one) => ({ id: one.id, ...title }))
              : { name };
        return Promise.resolve({ kind: 'answered', data: { result } });
      };
      rmSync(join(folder, 'systems'), { recursive: true, force: true });
      const [listed = '', , agencies = ''] = (await readSystems(folder, ask, NOW)).split('\n');
      const sites = onSystems(folder, NOW).map(({ jobs: its }) => its.length);
      return [sites, listed.split(' sites')[0], agencies.trim().split(' jobs')[0]];
    };
    const leftOut = (agencies: number, jobs: number) =>
      `${String(agencies)} are recruitment agencies’, whose ${String(jobs)}`;
    expect(await on('Northwind Freight', [theirs, theirs, ours])).toEqual([
      [3],
      '3 jobs on 1',
      leftOut(0, 0),
    ]);
    const left = [[], '0 jobs on 0'];
    expect(await on('Northwind Freight', [theirs, ours])).toEqual([...left, leftOut(1, 2)]);
    expect(await on('Northwind Staffing', [theirs])).toEqual([...left, leftOut(1, 1)]);
    // Two that are still listed, and gone, are nobody's.
    const withGone = [theirs, ours, undefined, undefined];
    expect(await on('Northwind Freight', withGone)).toEqual([...left, leftOut(1, 2)]);
    // One that doesn't say its name goes by its address.
    const unnamed = await on('', [theirs], 'northwind-staffing.bamboohr.com');
    expect(unnamed).toEqual([...left, leftOut(1, 1)]);
    // It has none that are anybody's.
    expect(await on('Northwind Staffing', [])).toEqual([[0], '0 jobs on 0', leftOut(0, 0)]);
  });

  it('takes whose a job is from its list, where its own page doesn’t say', async () => {
    writeOnSystems(folder, ['northwind.zohorecruit.com']);
    const inField = (id: string, value: unknown) =>
      `<input type="hidden" value="${JSON.stringify(value).replaceAll('"', '&#34;')}" id="${id}">`;
    const diver = { id: '4401', Posting_Title: 'Diver', Publish: true, Is_Locked: false };
    const list =
      inField('meta', { org_info: { company_name: 'Northwind Freight AB', type: 'internal' } }) +
      inField('jobs', [diver, { ...diver, id: '4402', Job_Description: 'Go down.' }]);
    const own = `<script>var jobs = JSON.parse('${JSON.stringify([diver])}');</script>`;
    const ask: Ask = (address) =>
      Promise.resolve(
        address.startsWith('https://app.jazz.co/')
          ? { kind: 'failed', why: 'HTTP 503' }
          : { kind: 'answered', data: address.endsWith('/careers') ? list : own },
      );
    await readSystems(folder, ask, NOW);
    const [site, ...others] = onSystems(folder, NOW);
    expect(others).toEqual([]);
    expect(site).toMatchObject({ isNamed: true, employer: { company: 'Northwind Freight AB' } });
    expect(site?.jobs.map(({ job }) => job)).toEqual(['jobs/Careers/4401', 'jobs/Careers/4402']);
  });

  it('leaves alone for two months a site that says it’s an agency’s, or gone', async () => {
    const hosts = ['northwind', 'kelpline', 'tidewater'].map((one) => `${one}.zohorecruit.com`);
    writeOnSystems(folder, hosts);
    const field = (id: string, value: unknown) =>
      `<input type="hidden" value="${JSON.stringify(value).replaceAll('"', '&#34;')}" id="${id}">`;
    const theirs = (type: string) => field('meta', { org_info: { type } }) + field('jobs', []);
    const pages = [theirs('internal'), theirs('staffing'), '<title>Page does not exist</title>'];
    const asked: string[] = [];
    const ask: Ask = (address) => {
      const { hostname } = new URL(address);
      const at = hosts.indexOf(hostname);
      if (at >= 0) asked.push(hostname);
      return Promise.resolve(
        at < 0 ? { kind: 'failed', why: 'HTTP 503' } : { kind: 'answered', data: pages[at] },
      );
    };
    const said = await readSystems(folder, ask, NOW);
    expect(said).toContain('\n  1 are gone, and 0 have');
    expect(said).toContain('\n  1 are recruitment agencies’, whose 0 jobs are left out');
    expect(onSystems(folder, NOW).map(({ employer }) => employer.name)).toEqual([hosts[0]]);
    expect(asked).toHaveLength(3);
    await readSystems(folder, ask, NOW + 59 * DAY);
    expect(asked.slice(3)).toEqual([hosts[0]]);
    await readSystems(folder, ask, NOW + 60 * DAY);
    expect(asked.slice(4).sort()).toEqual(hosts.slice(1).sort());
  });

  it('keeps whose a job is, where its posting says it', async () => {
    writeOnSystems(folder, ['northwind.careerplug.com']);
    const item = (id: number, name: string) => ({
      item: {
        '@type': 'JobPosting',
        title: 'Deckhand',
        description: '',
        identifier: { value: String(id) },
        hiringOrganization: { name },
      },
    });
    const itemListElement = [item(1, 'Northwind Freight'), item(2, 'Northwind Air')];
    const data = `<body class="microsite"><script type="application/ld+json">${JSON.stringify({ itemListElement })}</script>`;
    await readSystems(folder, () => Promise.resolve({ kind: 'answered', data }), NOW);
    const each = onSystems(folder, NOW);
    expect(each.map(({ employer: { company }, jobs }) => [company, jobs.length])).toEqual([
      ['Northwind Freight', 1],
      ['Northwind Air', 1],
    ]);
  });

  describe('on Work at a Startup, where each company’s page names others', () => {
    /** Companies there by their names in its addresses: their jobs' titles, whom they name, and more. */
    interface Startup {
      jobs?: Record<number, string>;
      names?: string[];
      url?: string;
    }
    /** The site with these on it, and what was asked of it: its front page names the first. */
    function startups(all: Record<string, Startup>, front = Object.keys(all).slice(0, 1)) {
      const asked: string[] = [];
      const slugs = (of: readonly string[]) => of.map((slug) => ({ slug }));
      const company = (slug: string) => ({ name: `${slug} Ltd`, slug });
      const pageAt = (path: string): string | undefined => {
        if (path === '') {
          const hiringCompanies = front.map((slug) => ({ path: `/companies/${slug}` }));
          return drawnFrom({ hiringCompanies, jobs: [] });
        }
        const [kind, at = ''] = path.split('/');
        if (kind === 'companies') {
          const { jobs = {}, names = [], url } = all[at] ?? {};
          const listed = Object.entries(jobs).map(([id, title]) => ({ id: Number(id), title }));
          const its = { ...company(at), jobs: listed, url };
          const props = { company: its, otherCompanies: slugs(names) };
          return all[at] && drawnFrom(props);
        }
        const [slug = '', its] = Object.entries(all).find(([, { jobs }]) => jobs?.[+at]) ?? [];
        const said = { title: its?.jobs?.[+at], location: 'Ystad, SE', descriptionHtml: 'Sail.' };
        return its && drawnFrom({ job: said, company: company(slug) });
      };
      const ask: Ask = (address, what) => {
        if (!address.startsWith(STARTUPS)) {
          return Promise.resolve({ kind: 'failed', why: 'HTTP 503' });
        }
        expect(what).toBe('page');
        asked.push(address.slice(STARTUPS.length));
        const data = pageAt(asked.at(-1) ?? '');
        return Promise.resolve(data === undefined ? { kind: 'gone' } : { kind: 'answered', data });
      };
      return { ask, asked };
    }
    const THREE = {
      kelpline: { jobs: { 1: 'Diver' }, names: ['northwind', 'kelpline'] },
      northwind: { jobs: { 2: 'Purser', 3: 'Pilot' }, names: ['kelpline', 'pike'] },
      pike: { names: ['gone'] },
    };

    it('finds them all from its front page, each read once', async () => {
      const { ask, asked } = startups(THREE);
      const said = await readSystems(folder, ask, NOW);
      expect(said).toContain('3 jobs on 2 sites on job systems, of 4: 4 of the 4 due read\n');
      expect(asked.toSorted()).toEqual([
        '',
        ...['companies/gone', 'companies/kelpline', 'companies/northwind', 'companies/pike'],
        ...['jobs/1', 'jobs/2', 'jobs/3'],
      ]);
      const kelpline = onSystems(folder, NOW).find(({ employer }) => employer.name === 'kelpline');
      expect(kelpline).toMatchObject({
        employer: { board: 'work-at-a-startup', name: 'kelpline', company: 'kelpline Ltd' },
        jobs: [{ job: '1', title: 'Diver', places: ['Ystad, Sweden'], countries: ['SE'] }],
      });
      expect(held().toSorted()).toEqual([
        ['kelpline', '1 Diver'],
        ['northwind', '2 Purser', '3 Pilot'],
        ['pike'],
      ]);
    });

    it('keeps the website each says it has, as it is now', async () => {
      const all = {
        kelpline: { jobs: { 1: 'Diver' }, names: ['northwind', 'pike'], url: 'kelpline.example' },
        northwind: { jobs: { 2: 'Purser' }, url: 'https://northwind.example/' },
        pike: { url: 'https://pike.example/' },
      };
      await readSystems(folder, startups(all).ask, NOW);
      const kelpline = ['https://kelpline.example/', 'kelpline Ltd'];
      // One with no jobs isn't among them.
      expect(websitesOnSystems(folder).toSorted()).toEqual([
        kelpline,
        ['https://northwind.example/', 'northwind Ltd'],
      ]);
      const now = { ...all, northwind: { jobs: { 2: 'Purser' }, url: 'N/A' } };
      await readSystems(folder, startups(now).ask, NOW + 20 * HOUR);
      expect(websitesOnSystems(folder)).toEqual([kelpline]);

      // One that doesn't say what it's called goes by its address.
      const website = 'https://harbour.example/';
      const jobs = { 1: { said: '', readAt: NOW, job: { job: '1', title: 'Diver' } } };
      const its = { readAt: NOW, triedAt: NOW, website, jobs };
      writeEntries(join(folder, 'systems'), [['www.workatastartup.com/harbour-ferries', its]]);
      expect(websitesOnSystems(folder)).toEqual([[website, 'Harbour Ferries']]);
    });

    it('goes on with those it knows, once a day, and with any new one', async () => {
      await readSystems(folder, startups(THREE).ask, NOW);
      const now = { ...THREE, harbour: { jobs: { 4: 'Cook' } } };
      const soon = startups(now, []);
      await readSystems(folder, soon.ask, NOW + 19 * HOUR);
      expect(soon.asked).toEqual(['']);
      // Its front page names none of them now.
      const later = startups({ ...now, northwind: { names: ['harbour'] } }, []);
      await readSystems(folder, later.ask, NOW + 20 * HOUR);
      expect(later.asked).toEqual([
        '',
        ...['companies/kelpline', 'companies/northwind', 'companies/harbour', 'jobs/4'],
      ]);
      expect(held(NOW + 20 * HOUR).toSorted()).toEqual([
        ['harbour', '4 Cook'],
        ['kelpline', '1 Diver'],
        ['northwind'],
        ['pike'],
      ]);
    });

    it('has those it knows still, where its front page can’t be read', async () => {
      await readSystems(folder, startups(THREE).ask, NOW);
      const down: Ask = () => Promise.resolve({ kind: 'failed', why: 'HTTP 503' });
      await readSystems(folder, down, NOW + DAY);
      expect(held(NOW + DAY)).toHaveLength(3);
    });
  });

  it('forgets a site that isn’t in its list any more', async () => {
    await readSystems(folder, system({ [NORTHWIND]: northwind({ 65: 'Diver' }) }).ask, NOW);
    await readSystems(folder, system({}).ask, NOW + DAY);
    expect(held(NOW + DAY)).toEqual([]);
  });
});

describe('reading a system whose lists have the postings', () => {
  const SITE = 'jobs.gem.com/northwind-com';
  /** An employer’s list there, of its jobs’ titles by when each last changed. */
  function gem(jobs: Record<string, string>, title = 'Careers') {
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify([SITE]));
    const asked: string[] = [];
    const ask: Ask = (address, what) => {
      if (address.startsWith('https://app.jazz.co/') || address === STARTUPS) {
        return Promise.resolve({ kind: 'failed', why: 'HTTP 502' });
      }
      asked.push(`${what ?? 'list'} ${address}`);
      const list = Object.entries(jobs).map(([changed, name]) => ({
        absolute_url: `https://${SITE}/${name.toLowerCase()}`,
        title: name,
        content: '<p>5 years of Kotlin</p>',
        location: { name: 'Ystad, Sweden' },
        updated_at: changed,
      }));
      const data = what === 'page' ? `<title>${title}</title>` : list;
      return Promise.resolve({ kind: 'answered', data });
    };
    return { ask, asked };
  }

  it('asks for the list alone, and for the name of its employer once', async () => {
    const { ask, asked } = gem({ 1: 'Pilot', 2: 'Cook' }, 'Northwind Freight Careers');
    await readSystems(folder, ask, NOW);
    await readSystems(folder, ask, NOW + DAY);
    const list = 'list https://api.gem.com/job_board/v0/northwind-com/job_posts/';
    expect(asked).toEqual([list, `page https://${SITE}`, list]);
    expect(onSystems(folder, NOW + DAY)).toMatchObject([
      {
        employer: { board: 'careers', name: 'jobs.gem.com', company: 'Northwind Freight' },
        jobs: [
          { job: 'northwind-com/pilot', title: 'Pilot', countries: ['SE'], asks: { years: 5 } },
          { job: 'northwind-com/cook', title: 'Cook', foundAt: NOW },
        ],
      },
    ]);
  });

  it('has as many jobs as its list does, whatever a run asks for apart', async () => {
    const jobs = Array.from({ length: 201 }, (_, at) => [String(at), `Diver-${String(at)}`]);
    await readSystems(folder, gem(Object.fromEntries(jobs) as Record<string, string>).ask, NOW);
    expect(onSystems(folder, NOW)[0]?.jobs).toHaveLength(201);
  });

  it('calls an employer by its name in the address where its page doesn’t say', async () => {
    await readSystems(folder, gem({ 1: 'Pilot' }).ask, NOW);
    expect(onSystems(folder, NOW)[0]?.employer.company).toBe('Northwind');
  });
});

describe('reading a system whose lists say enough to show their jobs by', () => {
  const ON = 'recruiting.paylocity.com/';
  const [GROUP, OWN, OTHER] = ['1', '2', '3'].map(
    (one) => `${ON}${one}f0e8a52-0c1d-4b7e-9a36-1d2c3b4a5e6f`,
  ) as [string, string, string];
  interface List {
    title: string;
    /** Its jobs' titles, by their numbers. */
    jobs: Record<number, string>;
  }
  /** Employers with a list there, and what was asked for: a list's address, or a job's number. */
  function lists(all: Record<string, List>, refusing: readonly number[] = []) {
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify(Object.keys(all)));
    const asked: (string | number)[] = [];
    const ask: Ask = (address) => {
      const [, at = '', id = ''] = /jobs\/(All|Details\/\d+)\/(.*)$/.exec(address) ?? [];
      const its = all[ON + id];
      if (its === undefined) return Promise.resolve({ kind: 'failed', why: 'HTTP 502' });
      const number = Number(at.split('/')[1]);
      asked.push(at === 'All' ? ON + id : number);
      if (refusing.includes(number)) return Promise.resolve({ kind: 'failed', why: 'HTTP 503' });
      const Jobs = Object.entries(its.jobs).map(([JobId, JobTitle]) => ({
        JobId: Number(JobId),
        JobTitle,
        JobLocation: { City: 'Ystad', State: null, Country: 'Sweden' },
      }));
      const list = JSON.stringify({ ModuleTitle: its.title, Jobs });
      const data =
        at === 'All'
          ? `<script>window.pageData = ${list};</script>`
          : '<div class="job-listing-header">Requirements</div><p>5 years of Kotlin</p>';
      return Promise.resolve({ kind: 'answered', data });
    };
    return { ask, asked };
  }
  const numbered = (first: number, length: number) =>
    Object.fromEntries(
      Array.from({ length }, (_, at) => [first + at, `Diver ${String(first + at)}`]),
    ) as Record<number, string>;
  /**
   * What each employer has, by its name, with the years that each job's posting asks for where that's
   * read.
   */
  const said = (now = NOW) =>
    onSystems(folder, now)
      .toSorted((a, b) => a.employer.company.localeCompare(b.employer.company))
      .map(({ employer, jobs, isNamed, isWhole }) => [
        employer.company,
        ...jobs.map(({ title, asks }) => `${title} ${String(asks?.years)}`),
        ...(isNamed ? [] : ['by its address']),
        ...(isWhole ? [] : ['and more']),
      ]);

  it('reads every list before any posting, and shows its jobs by that until theirs are read', async () => {
    const all: Record<string, List> = {
      [OWN]: { title: 'Kelpline', jobs: { 7: 'Diver', 8: 'Purser' } },
      [OTHER]: { title: 'Tidewater', jobs: {} },
    };
    const { ask, asked } = lists(all);
    expect(await readSystems(folder, ask, NOW)).toContain(', and 1 have postings still to be read');
    expect(asked).toEqual([OWN, OTHER]);
    expect(said()).toEqual([
      ['Kelpline', 'Diver undefined', 'Purser undefined', 'and more'],
      ['Tidewater'],
    ]);
    asked.length = 0;
    await readSystems(folder, ask, NOW + HOUR);
    expect(asked).toEqual([OWN, 7, 8]);
    expect(said()[0]).toEqual(['Kelpline', 'Diver 5', 'Purser 5']);
    const kept = onSystems(folder, NOW).flatMap(({ jobs }) => jobs);
    expect(kept.map(({ foundAt }) => foundAt)).toEqual([NOW, NOW]);
  });

  it('reads a site with jobs again within a day', async () => {
    const { ask, asked } = lists({ [OWN]: { title: 'Kelpline', jobs: { 7: 'Diver' } } });
    await readSystems(folder, ask, NOW);
    await readSystems(folder, ask, NOW + HOUR);
    asked.length = 0;
    await readSystems(folder, ask, NOW + 20 * HOUR);
    expect(asked).toEqual([]);
    await readSystems(folder, ask, NOW + 21 * HOUR);
    expect(asked).toEqual([OWN]);
  });

  it('comes to a site’s first list before the postings of others', async () => {
    const one = { [OWN]: { title: 'Kelpline', jobs: { 7: 'Diver' } } };
    await readSystems(folder, lists(one).ask, NOW);
    const { ask, asked } = lists({ ...one, [OTHER]: { title: 'Tidewater', jobs: { 9: 'Cook' } } });
    await readSystems(folder, ask, NOW + HOUR);
    expect(asked.slice(0, 2)).toEqual([OTHER, OWN]);
  });

  it('goes by the list for a job whose posting can’t be read, and by its posting once it was', async () => {
    const kelpline = (jobs: Record<number, string>) => ({ [OWN]: { title: 'Kelpline', jobs } });
    await readSystems(folder, lists(kelpline({ 7: 'Diver', 8: 'Purser' })).ask, NOW);
    await readSystems(folder, lists(kelpline({ 7: 'Diver', 8: 'Purser' }), [7]).ask, NOW + HOUR);
    expect(said()).toEqual([['Kelpline', 'Diver undefined', 'Purser 5', 'and more']]);
    const later = lists(kelpline({ 7: 'Night Diver', 8: 'Head Purser' }), [7, 8]);
    await readSystems(folder, later.ask, NOW + 2 * HOUR);
    expect(said()).toEqual([['Kelpline', 'Night Diver undefined', 'Purser 5', 'and more']]);
  });

  it('calls a site’s employer what its list does, and a job’s what its posting does', async () => {
    const all = { [GROUP]: { title: 'Northwind Group', jobs: { 7: 'Diver', 8: 'Purser' } } };
    const { ask } = lists(all, [8]);
    const way = (name: string) => `<a href="x/jobs/All/1" class="breadcrumb-link">${name}</a>`;
    const inGroup: Ask = async (address) => {
      const answer = await ask(address);
      if (answer.kind !== 'answered' || !address.includes('/Details/')) return answer;
      return { ...answer, data: way('All Jobs') + way('Kelpline') + String(answer.data) };
    };
    await readSystems(folder, ask, NOW);
    await readSystems(folder, inGroup, NOW + HOUR);
    expect(said()).toEqual([
      ['Kelpline', 'Diver 5', 'and more'],
      ['Northwind Group', 'Purser undefined', 'and more'],
    ]);
  });

  it('shows a job that’s on two lists once, on the shorter', async () => {
    const own = { 7: 'Diver', 8: 'Purser' };
    const all = {
      [GROUP]: { title: 'Northwind Group', jobs: { ...own, 9: 'Cook' } },
      [OWN]: { title: 'Kelpline', jobs: own },
      [OTHER]: { title: 'Tidewater', jobs: { 9: 'Cook' } },
    };
    const { ask } = lists(all);
    await readSystems(folder, ask, NOW);
    await readSystems(folder, ask, NOW + HOUR);
    expect(said()).toEqual([
      ['Kelpline', 'Diver 5', 'Purser 5'],
      // It has some open, though all of them are shown as its companies'.
      ['Northwind Group', 'and more'],
      ['Tidewater', 'Cook 5'],
    ]);
  });

  it('shows it on the same one of two that are as long, whichever was found first', async () => {
    const jobs = { 7: 'Diver' };
    const [group, own] = [
      { title: 'Northwind Group', jobs },
      { title: 'Kelpline', jobs },
    ];
    const shown = [
      ['Kelpline', 'and more'],
      ['Northwind Group', 'Diver undefined', 'and more'],
    ];
    await readSystems(folder, lists({ [GROUP]: group, [OWN]: own }).ask, NOW);
    expect(said()).toEqual(shown);
    rmSync(join(folder, 'systems'), { recursive: true });
    await readSystems(folder, lists({ [OWN]: own, [GROUP]: group }).ask, NOW);
    expect(said()).toEqual(shown);
  });

  it('shows it on the other once the shorter can’t be read', async () => {
    const jobs = { 7: 'Diver' };
    const group = { [GROUP]: { title: 'Northwind Group', jobs: { ...jobs, 9: 'Cook' } } };
    const both = lists({ ...group, [OWN]: { title: 'Kelpline', jobs } });
    await readSystems(folder, both.ask, NOW);
    const down: Ask = (address) =>
      address.endsWith(OWN.slice(ON.length))
        ? Promise.resolve({ kind: 'failed', why: 'HTTP 503' })
        : both.ask(address);
    await readSystems(folder, down, NOW + 4 * DAY);
    expect(said(NOW + 4 * DAY)).toEqual([
      ['Kelpline', 'and more'],
      ['Northwind Group', 'Diver 5', 'Cook 5'],
    ]);
  });

  it('asks for no more postings than of any site, once its list has been read', async () => {
    const { ask, asked } = lists({ [OWN]: { title: 'Kelpline', jobs: numbered(100, 201) } });
    await readSystems(folder, ask, NOW);
    await readSystems(folder, ask, NOW + HOUR);
    expect(asked).toHaveLength(2 + 200);
    expect(onSystems(folder, NOW)[0]?.jobs).toHaveLength(201);
  });
});

describe('reading a system that lists everyone’s jobs together', () => {
  /** Its lists, each of pages by their employers' names there, or none that can be read. */
  function lists(...files: (string[] | 'down')[]) {
    const asked: string[] = [];
    const ask: Ask = (address, what) => {
      const { hostname, pathname } = new URL(address);
      if (hostname === 'app.jazz.co') {
        const pages = files[Number(pathname.at(-1))] ?? [];
        if (pages === 'down') return Promise.resolve({ kind: 'failed', why: 'HTTP 502' });
        const urls = pages.map((page) => {
          const [name = '', id = '', title = ''] = page.split('/');
          const loc = `https://${name}.applytojob.com/apply/${id}/${title}?source=GS`;
          return `<url><loc>${loc}</loc></url>`;
        });
        const data = `<urlset xmlns="http://x">${urls.join('')}</urlset>`;
        return Promise.resolve({ kind: 'answered', data });
      }
      if (address === STARTUPS) return Promise.resolve({ kind: 'gone' });
      expect(what).toBe('page');
      const id = pathname.split('/').at(-1) ?? '';
      asked.push(`${hostname.split('.')[0] ?? ''}/${id}`);
      const job = {
        '@type': 'JobPosting',
        title: `Diver ${id}`,
        description: '<p>5 years of Kotlin</p>',
        hiringOrganization: { name: 'Kelpline Ports' },
        jobLocation: { address: { addressLocality: 'Portland', addressRegion: 'OR' } },
      };
      const data = `<script type="application/ld+json">${JSON.stringify(job)}</script>`;
      return Promise.resolve({ kind: 'answered', data });
    };
    return { ask, asked };
  }

  it('has each employer’s jobs from all of its lists, asking for each page once', async () => {
    const all = [['kelpline/aB1/Diver', 'tidewater/cD2/Diver'], ['kelpline/eF3/Night-Diver']];
    const first = lists(...all);
    await readSystems(folder, first.ask, NOW);
    expect(first.asked.toSorted()).toEqual(['kelpline/aB1', 'kelpline/eF3', 'tidewater/cD2']);
    const theirs = onSystems(folder, NOW).find(({ employer }) => employer.name === KELPLINE);
    expect(theirs).toMatchObject({
      employer: { board: 'careers', name: KELPLINE, company: 'Kelpline Ports' },
      jobs: [
        { job: 'apply/aB1', title: 'Diver aB1', countries: ['US'], asks: { years: 5 } },
        { job: 'apply/eF3', title: 'Diver eF3' },
      ],
    });
    // What's new is asked for in every run, and what's gone from them is closed.
    const later = lists(['kelpline/aB1/Diver', 'kelpline/gH4/Purser']);
    await readSystems(folder, later.ask, NOW + HOUR);
    expect(later.asked).toEqual(['kelpline/gH4']);
    expect(held(NOW + HOUR)).toEqual([[KELPLINE, 'apply/aB1 Diver aB1', 'apply/gH4 Diver gH4']]);
  });

  it('leaves its employers as they were where one of its lists can’t be read', async () => {
    await readSystems(folder, lists(['kelpline/aB1/Diver']).ask, NOW);
    const later = lists(['tidewater/cD2/Diver'], 'down');
    const said = await readSystems(folder, later.ask, NOW + HOUR);
    expect(said).toContain('  The lists of applytojob.com couldn’t be read: HTTP 502');
    expect(later.asked).toEqual([]);
    expect(held(NOW + HOUR)).toEqual([[KELPLINE, 'apply/aB1 Diver aB1']]);
    expect(held(NOW + 3 * DAY + 1)).toEqual([[KELPLINE, 'and more']]);
  });

  it('says why its pages couldn’t be read, though their sites count as read', async () => {
    const pages = ['kelpline/aB1/Diver', 'kelpline/eF3/Night-Diver', 'tidewater/cD2/Diver'];
    const { ask } = lists(pages);
    // One is refused, and then the host stops answering.
    const refusing: Ask = (address, what) =>
      address.startsWith('https://app.jazz.co/')
        ? ask(address, what)
        : Promise.resolve({
            kind: 'failed',
            why: address.endsWith('/aB1') ? 'HTTP 403' : GIVEN_UP,
          });
    const said = await readSystems(folder, refusing, NOW);
    expect(said.split('\n')).toEqual([
      '0 jobs on 0 sites on job systems, of 2: 2 of the 2 due read',
      '  0 are gone, and 2 have postings still to be read; 0 postings have no job in them',
      '  0 are recruitment agencies’, whose 0 jobs are left out',
      expect.stringContaining('Postings that couldn’t be read: the host stopped answering: 2, '),
      '  Postings that couldn’t be read: HTTP 403: 1, such as kelpline.applytojob.com/apply/aB1',
    ]);
  });

  it('reads the others’ sites meanwhile', async () => {
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify([NORTHWIND]));
    const bamboo = system({ [NORTHWIND]: northwind({ 65: 'Diver' }) });
    const { ask } = lists('down');
    const both: Ask = (address, what) =>
      address.includes('bamboohr') ? bamboo.ask(address) : ask(address, what);
    await readSystems(folder, both, NOW);
    expect(held()).toEqual([[NORTHWIND, 'careers/65 Diver']]);
  });
});

describe('reading a system whose jobs need what it says of their employer', () => {
  const ON = 'www.applitrack.com/';
  const [KELPWICK, PELLWORTH, COUNTY] = ['kelpwick', 'pellworth', 'saltmarsh'].map(
    (name) => ON + name,
  ) as [string, string, string];
  const LIST = '/onlineapp/jobpostings/Output.asp?all=1&embed=1';
  const FRONT = '/onlineapp/default.aspx';
  /** What's at each site there: its list, and its front page unless that can't be read. */
  function there(all: Record<string, { jobs: Record<string, MadeUp>; front?: string }>) {
    writeFileSync(join(folder, 'on-systems.json'), JSON.stringify([KELPWICK, COUNTY]));
    const asked: string[] = [];
    const ask: Ask = (address) => {
      const site = Object.keys(all).find((one) => address.startsWith(`https://${one}/`));
      if (site === undefined) return Promise.resolve({ kind: 'gone' });
      asked.push(address.replace(`https://${ON}`, '').replace(LIST, '').replace(FRONT, ' front'));
      const { jobs = {}, front } = all[site] ?? {};
      if (address.endsWith(LIST)) return Promise.resolve({ kind: 'answered', data: listOf(jobs) });
      return Promise.resolve(
        front === undefined
          ? { kind: 'failed', why: 'HTTP 500' }
          : { kind: 'answered', data: front },
      );
    };
    return { ask, asked };
  }
  /** Each employer's jobs, with where they are. */
  const said = (now: number) =>
    onSystems(folder, now).map(({ employer, jobs }) => [
      employer.company,
      ...jobs.map(({ title, places }) => `${title}, ${places.join(' or ')}`),
    ]);
  const front = frontOf('Kelpwick School District');

  it('has its jobs where their employer is, and asks for that once', async () => {
    const jobs = {
      1: { title: 'Night&nbspCook' },
      2: { title: 'Diver' },
      4: { closes: '2/1/2027' },
    };
    const { ask, asked } = there({ [KELPWICK]: { jobs, front } });
    await readSystems(folder, ask, NOW);
    expect(asked).toEqual(['kelpwick', 'kelpwick front']);
    expect(said(NOW)).toEqual([
      ['Kelpwick School District', 'Night Cook, Kelpwick, UT', 'Diver, Kelpwick, UT'],
    ]);
    expect(websitesOnSystems(folder)).toEqual([
      ['http://www.kelpwick.example/', 'Kelpwick School District'],
    ]);
    asked.length = 0;
    const more = there({ [KELPWICK]: { jobs: { ...jobs, 3: { title: 'Purser' } } } });
    await readSystems(folder, more.ask, NOW + DAY);
    expect(more.asked).toEqual(['kelpwick']);
    expect(said(NOW + DAY)[0]).toContain('Purser, Kelpwick, UT');
  });

  it('waits with its jobs until that can be read, and says something', async () => {
    const jobs = { 1: { title: 'Night Cook' }, 2: { title: 'Diver', district: 'Kelpton Schools' } };
    const first = await readSystems(folder, there({ [KELPWICK]: { jobs } }).ask, NOW);
    expect(first).toContain('HTTP 500: 1, such as www.applitrack.com/kelpwick');
    expect(said(NOW)).toEqual([['Kelpwick']]);
    const offline = there({ [KELPWICK]: { jobs, front: OFFLINE } });
    expect(await readSystems(folder, offline.ask, NOW + 3 * DAY)).toContain(
      'nothing says whose it is: 1, such as www.applitrack.com/kelpwick',
    );
    expect(said(NOW + 3 * DAY)).toEqual([['Kelpwick']]);
    await readSystems(folder, there({ [KELPWICK]: { jobs, front } }).ask, NOW + 6 * DAY);
    expect(said(NOW + 6 * DAY)).toEqual([
      ['Kelpwick School District', 'Night Cook, Kelpwick, UT'],
      ['Kelpton Schools', 'Diver, Utah'],
    ]);
  });

  it('reads that again within the month, and does without where it can’t', async () => {
    const jobs = { 1: { title: 'Night Cook' } };
    await readSystems(folder, there({ [KELPWICK]: { jobs, front } }).ask, NOW);
    const soon = there({ [KELPWICK]: { jobs, front: LEFT } });
    await readSystems(folder, soon.ask, NOW + 29 * DAY);
    expect(soon.asked).toEqual(['kelpwick']);
    const down = there({ [KELPWICK]: { jobs: { ...jobs, 2: { title: 'Purser' } } } });
    await readSystems(folder, down.ask, NOW + 30 * DAY);
    expect(down.asked).toEqual(['kelpwick', 'kelpwick front']);
    expect(said(NOW + 30 * DAY)).toEqual([
      ['Kelpwick School District', 'Night Cook, Kelpwick, UT', 'Purser, Kelpwick, UT'],
    ]);
    // Nor does one that says nothing change what's known, or count as read.
    for (const day of [31, 32]) {
      const offline = there({ [KELPWICK]: { jobs, front: OFFLINE } });
      await readSystems(folder, offline.ask, NOW + day * DAY);
      expect(offline.asked).toEqual(['kelpwick', 'kelpwick front']);
      expect(said(NOW + day * DAY)[0]).toContain('Night Cook, Kelpwick, UT');
    }
    // One that no longer says where it is leaves that as it was.
    const renamed = { jobs: { 3: { title: 'Purser' } }, front: frontOf('Kelpwick Schools', '') };
    await readSystems(folder, there({ [KELPWICK]: renamed }).ask, NOW + 33 * DAY);
    expect(said(NOW + 33 * DAY)).toEqual([['Kelpwick Schools', 'Purser, Kelpwick, UT']]);
    // Its list is as it was, but it has left.
    const left = await readSystems(folder, soon.ask, NOW + 63 * DAY);
    expect(left).toContain('0 jobs on 0 sites');
    expect(said(NOW + 63 * DAY)).toEqual([]);
  });

  it('has the jobs of others on its list under their names, with only the state', async () => {
    const own = 'Saltmarsh County Schools';
    const jobs = {
      1: { title: 'Night Cook', district: 'Kelpton Schools' },
      2: { title: 'Diver', district: own },
      3: { title: 'Purser', district: 'Kelpton Schools' },
    };
    const { ask } = there({ [COUNTY]: { jobs, front: frontOf(own) } });
    await readSystems(folder, ask, NOW);
    expect(said(NOW)).toEqual([
      ['Kelpton Schools', 'Night Cook, Utah', 'Purser, Utah'],
      [own, 'Diver, Kelpwick, UT'],
    ]);
    // It's still the county's site, whoever the last of its jobs is with.
    expect(websitesOnSystems(folder)).toEqual([['http://www.kelpwick.example/', own]]);
  });

  it('reads the sites that a list names, then and after', async () => {
    const pellworth = {
      [PELLWORTH]: { jobs: { 1: { title: 'Diver' } }, front: frontOf('Pellworth Schools') },
    };
    const county = { [COUNTY]: { jobs: { 1: { on: 'Pellworth' } }, front } };
    const { ask, asked } = there({ ...county, ...pellworth });
    await readSystems(folder, ask, NOW);
    expect(asked).toEqual(['saltmarsh', 'pellworth', 'pellworth front']);
    expect(said(NOW)).toContainEqual(['Pellworth Schools', 'Diver, Kelpwick, UT']);
    const later = there(pellworth);
    await readSystems(folder, later.ask, NOW + DAY);
    expect(later.asked).toEqual(['pellworth']);
  });
});
