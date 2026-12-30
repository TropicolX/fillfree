import { describe, expect, it } from 'vitest';
import { GIVEN_UP, OUT_OF_TIME, type Answer } from './ask';
import type { Titles } from './known-titles';
import { isAskedInPart, readLinked, type Linked } from './linked-site';
import { rulesIn } from './robots';

const SITE = 'https://www.kelpline.example';
const NOW = Date.UTC(2027, 0, 11);
const DAY = 24 * 60 * 60 * 1000;
const TITLES: Titles = {
  titles: new Set(['night pilot', 'fleet planner', 'cook']),
  roles: new Set(['pilot']),
};
const TOWNS = new Map([['Pellworth', { country: 'NO', size: 9000 }]]);
const TELLING = {
  titles: TITLES,
  named: (name: string) => TOWNS.get(name),
  isTown: (name: string) => TOWNS.has(name),
};

const page = (data: string, from?: string): Answer => ({
  kind: 'answered',
  data,
  ...(from !== undefined && { from }),
});
const REFUSED: Answer = { kind: 'failed', why: 'HTTP 403' };
const LATE: Answer = { kind: 'failed', why: OUT_OF_TIME };

const link = (to: string, says = to) => `<a href="${to}">${says}</a>`;
const MUCH = `<p>${'You sail our boats at night. '.repeat(14)}Send us your CV.</p>`;
/** A job's page with nothing but words on it. */
const job = (title: string, place = '') => page(`<h1>${title}</h1><p>${place}</p>${MUCH}`);
const FRONT = page(
  `<title>Kelpline Ports | Night boats</title>${link('/careers', 'Careers')}
  ${link('https://tidewater.example/careers', 'Careers at Tidewater')}`,
);
/** A site whose front page leads to a list of two jobs. */
const WEB: Record<string, Answer> = {
  '': FRONT,
  careers: page(link('/careers/night-pilot') + link('/careers/fleet-planner')),
  'careers/night-pilot': job('Night Pilot', 'Location: Pellworth'),
  'careers/fleet-planner': job('Fleet Planner', 'Hamburg'),
};

/** Reads a site, and gives what's kept and what was asked for, by where it is on the site. */
async function read(
  web: Record<string, Answer>,
  {
    last,
    now = NOW,
    robots = '',
    site = SITE,
  }: { last?: Linked; now?: number; robots?: string; site?: string } = {},
) {
  const asked: string[] = [];
  const ask = (address: string): Promise<Answer> => {
    const name = address.replace(`${site}/`, '');
    asked.push(name);
    return Promise.resolve(web[name] ?? { kind: 'gone' });
  };
  const came = await readLinked(site, rulesIn(robots, site), last, TELLING, ask, now);
  if ('why' in came) return { asked, why: came.why };
  const titles = Object.values(came.jobs).map(({ job }) => job.title);
  return { asked, came, titles };
}
/** What a site had when it was read before. */
async function readBefore(web = WEB, now = NOW): Promise<Linked> {
  const { came } = await read(web, { now });
  if (came === undefined) throw new Error('It has none');
  return came;
}

/** The lists it's read by the next time. */
const listsOf = (one: Linked | undefined) => Object.keys(one?.on ?? {});

describe('a site read by its own links', () => {
  it('has the jobs its lists link to, found from its front page on', async () => {
    const { came, asked } = await read(WEB);
    expect(asked).toEqual(['', 'careers', 'careers/night-pilot', 'careers/fleet-planner']);
    expect(came).toMatchObject({
      company: 'Kelpline Ports',
      on: { careers: { pages: ['careers/night-pilot', 'careers/fleet-planner'], readAt: NOW } },
      jobs: {
        'careers/night-pilot': {
          company: 'Kelpline Ports',
          readAt: NOW,
          inWords: true,
          job: { title: 'Night Pilot', places: ['Pellworth'], countries: ['NO'], foundAt: NOW },
        },
        'careers/fleet-planner': { job: { places: ['Hamburg'], countries: ['DE'] } },
      },
      others: {},
    });
    expect(came).not.toHaveProperty('more');
  });

  it('is looked for at the usual pages where its front page leads to none', async () => {
    const web = { ...WEB, '': page('<title>Kelpline</title>') };
    const { asked, titles } = await read(web);
    expect(asked.slice(0, 3)).toEqual(['', 'careers', 'jobs']);
    expect(titles).toEqual(['Night Pilot', 'Fleet Planner']);
  });

  it('is looked for two pages from the front one, three at each, and no further', async () => {
    const to = (...names: string[]) => page(names.map((name) => link(`/${name}`)).join(''));
    const { asked } = await read({
      '': to('jobs/a', 'jobs/b', 'jobs/c', 'jobs/d'),
      'jobs/a': to('jobs/b', 'jobs/a/1'),
      'jobs/b': page(['', 'jobs/a/1', 'jobs/b/1'].map((at) => link(`/${at}`, 'Jobs')).join('')),
      'jobs/c': to('jobs/c/1', 'jobs/c/2'),
      'jobs/a/1': to('jobs/a/1/x'),
    });
    expect(asked.slice(0, 4)).toEqual(['', 'jobs/a', 'jobs/b', 'jobs/c']);
    expect(asked.slice(4)).toEqual(['jobs/a/1', 'jobs/b/1', 'jobs/c/1']);
  });

  it('has what the links to a job say of it, and the country the site is in', async () => {
    const says = link('/careers/night-pilot', 'Night Pilot<br>Hamburg');
    const web = {
      ...WEB,
      careers: page(says + link('/careers/fleet-planner')),
      'careers/night-pilot': job('Night Pilot'),
      'careers/fleet-planner': job('Fleet Planner'),
    };
    const { came } = await read(web, { site: 'https://kelpline.se' });
    expect(came?.jobs).toMatchObject({
      'careers/night-pilot': { job: { places: ['Hamburg'], countries: ['DE'] } },
      'careers/fleet-planner': { job: { places: [], countries: ['SE'] } },
    });
  });

  it('is asked for only what its rules let in, at the pace they ask for', async () => {
    const { asked, titles } = await read(WEB, {
      robots: 'User-agent: *\nDisallow: /careers/fleet-planner',
    });
    expect(asked).not.toContain('careers/fleet-planner');
    expect(titles).toEqual(['Night Pilot']);
    expect((await read(WEB, { robots: 'User-agent: *\nDisallow: /careers' })).asked).toEqual(['']);
    const none = await read(WEB, { robots: 'User-agent: *\nDisallow: /' });
    expect(none).toEqual({ asked: [], why: 'its front page isn’t there' });
  });

  /** A job's page with data on it that says whose it is. */
  const cookAt = (name: string) => {
    const data = { '@type': 'JobPosting', title: 'Cook', hiringOrganization: { name } };
    return page(`<script type="application/ld+json">${JSON.stringify(data)}</script>`);
  };

  it('goes by the name in its data everywhere, where that’s one', async () => {
    const lists = page(`${link('/careers/night-pilot')}${link('/careers/a')}${link('/careers/b')}`);
    const web = { ...WEB, careers: lists, 'careers/a': cookAt('Kelp & Line') };
    const { came } = await read({ ...web, 'careers/b': cookAt('Kelp & Line') });
    expect(came?.company).toBe('Kelp & Line');
    const whose = (linked?: Linked) => Object.values(linked?.jobs ?? {}).map((job) => job.company);
    expect(whose(came)).toEqual(['Kelp & Line', 'Kelp & Line', 'Kelp & Line']);

    const { came: two } = await read({ ...web, 'careers/b': cookAt('Tidewater') });
    expect(two?.company).toBe('Kelpline Ports');
    expect(whose(two)).toEqual(['Kelpline Ports', 'Kelp & Line', 'Tidewater']);
  });

  it('can have data on some of its pages, which says whose the job is too', async () => {
    const { came } = await read({ ...WEB, 'careers/night-pilot': cookAt('Tidewater') });
    expect(came?.jobs['careers/night-pilot']).not.toHaveProperty('inWords');
    expect(came?.jobs['careers/night-pilot']).toMatchObject({
      company: 'Tidewater',
      job: { title: 'Cook' },
    });
  });

  it('can have its place in its address alone, as on SAP’s sites', async () => {
    const at = 'job/Reno-Night-Pilot-NV-89501/104233/';
    const marks = `<div class="jobDisplayShell" itemscope itemtype="http://schema.org/JobPosting">
      <meta itemprop="title" content="Night Pilot">${MUCH}</div>`;
    const { came } = await read({ ...WEB, careers: page(link(`/${at}`)), [at]: page(marks) });
    expect(Object.values(came?.jobs ?? {}).map(({ job }) => job)).toMatchObject([
      { title: 'Night Pilot', places: ['Reno, NV, United States'], countries: ['US'] },
    ]);
  });

  it('has none on a page that’s gone, leads elsewhere or has no job', async () => {
    const both = link('/careers/night-pilot') + link('/careers/fleet-planner');
    for (const other of [
      page(`<h1>Night Pilot</h1>${MUCH}${both}`, `${SITE}/careers`),
      page(`<h1>Night Pilot</h1>${MUCH}`, 'https://tidewater.example/careers/night-pilot'),
      page('<h1>Our crew</h1>'),
      { kind: 'gone' } as const,
    ]) {
      const { came, titles } = await read({ ...WEB, 'careers/night-pilot': other });
      expect(titles).toEqual(['Fleet Planner']);
      expect(came?.others).toEqual({ 'careers/night-pilot': NOW });
    }
  });

  it('is told why it can’t be read by its front page', async () => {
    expect(await read({ '': REFUSED })).toMatchObject({ why: 'HTTP 403' });
    expect(await read({})).toMatchObject({ why: 'its front page isn’t there' });
  });
});

describe('a site read by its own links again', () => {
  const later = NOW + 2 * DAY;

  it('is asked for its lists and what’s new on them alone', async () => {
    const last = await readBefore();
    const more = page(link('/careers/night-pilot') + link('/careers/cook'));
    const { asked, came, titles } = await read(
      { ...WEB, careers: more, 'careers/cook': job('Cook') },
      { last, now: later },
    );
    expect(asked).toEqual(['careers', 'careers/cook']);
    // What no list links to is no longer open.
    expect(titles).toEqual(['Night Pilot', 'Cook']);
    expect(came?.jobs['careers/night-pilot']?.readAt).toBe(NOW);
  });

  it('is looked for from its front page on where its lists have none', async () => {
    const last = await readBefore();
    const { asked, titles } = await read(
      { '': page(link('/jobs')), jobs: page(link('/jobs/cook')), 'jobs/cook': job('Cook') },
      { last, now: later },
    );
    expect(asked).toEqual(['careers', '', 'jobs', 'jobs/cook']);
    expect(titles).toEqual(['Cook']);
    expect((await read({ '': FRONT }, { last, now: later })).came?.jobs).toEqual({});
    // The list can be there still, and lead to another.
    const moved = {
      ...WEB,
      careers: page(link('/careers/open')),
      'careers/open': page(link('/careers/cook')),
      'careers/cook': job('Cook'),
    };
    const again = await read(moved, { last, now: later });
    expect(again.asked).toEqual(['careers', '', 'careers/open', 'careers/cook']);
    expect(again.titles).toEqual(['Cook']);
  });

  it('is looked for from its front page on after two weeks, as it may have more by then', async () => {
    const last = await readBefore();
    const web = {
      ...WEB,
      '': page(link('/careers') + link('/jobs')),
      jobs: page(link('/jobs/cook')),
      'jobs/cook': job('Cook'),
    };
    const soon = await read(web, { last, now: NOW + 13 * DAY });
    expect(soon.asked).toEqual(['careers']);
    expect(listsOf(soon.came)).toEqual(['careers']);
    expect(soon.came?.foundAt).toBe(NOW);
    const now = NOW + 14 * DAY;
    const { came, titles } = await read(web, { last: soon.came, now });
    expect(titles?.toSorted()).toEqual(['Cook', 'Fleet Planner', 'Night Pilot']);
    expect(listsOf(came)).toEqual(['careers', 'jobs']);
    expect(came?.foundAt).toBe(now);
    // So may one that still has pages to read.
    const unfinished = await read(web, { last: { ...last, more: true }, now });
    expect(unfinished.titles).toContain('Cook');
  });

  it('keeps a job in the language it was read in', async () => {
    const swedish = 'careers/sv/night-pilot';
    const last = await readBefore({
      ...WEB,
      careers: page(link(`/${swedish}`)),
      [swedish]: job('Night Pilot'),
    });
    const careers = page(link(`/${swedish}`) + link('/careers/en/night-pilot'));
    const { asked, came } = await read({ ...WEB, careers }, { last, now: later });
    expect(asked).toEqual(['careers']);
    expect(Object.keys(came?.jobs ?? {})).toEqual([swedish]);
  });

  it('has no job past the last day its page gives', async () => {
    const data = JSON.stringify({
      '@type': 'JobPosting',
      title: 'Cook',
      validThrough: new Date(NOW + DAY).toISOString(),
    });
    const web = {
      ...WEB,
      'careers/night-pilot': page(`<script type="application/ld+json">${data}</script>`),
    };
    const last = await readBefore(web);
    expect(Object.keys(last.jobs)).toContain('careers/night-pilot');
    expect((await read(web, { last, now: NOW + 5 * DAY })).titles).toEqual(['Fleet Planner']);
  });

  it('keeps the only lists it needs, those that have the most jobs first', async () => {
    const web = {
      '': page(link('/careers') + link('/jobs') + link('/jobs/crew')),
      careers: page(link('/careers/night-pilot')),
      jobs: page(link('/careers/night-pilot') + link('/careers/fleet-planner')),
      'jobs/crew': page(link('/careers/fleet-planner') + link('/careers/cook')),
      'careers/night-pilot': job('Night Pilot'),
      'careers/fleet-planner': job('Fleet Planner'),
      'careers/cook': job('Cook'),
    };
    expect(listsOf(await readBefore(web))).toEqual(['jobs', 'jobs/crew']);
  });

  it('has its pages opened again after two weeks, with a job and with none', async () => {
    const web = { ...WEB, 'careers/fleet-planner': page('<h1>Our fleet</h1>') };
    const last = await readBefore(web);
    const soon = await read(web, { last, now: NOW + 13 * DAY });
    expect(soon.asked).toEqual(['careers']);
    const now = NOW + 14 * DAY;
    const { asked, came } = await read(WEB, { last, now });
    expect(asked).toEqual(['careers', '', 'careers/night-pilot', 'careers/fleet-planner']);
    expect(came?.jobs).toMatchObject({
      'careers/night-pilot': { readAt: now, job: { foundAt: NOW } },
      'careers/fleet-planner': { readAt: now, job: { foundAt: now } },
    });
    expect(came?.others).toEqual({});
    // One can have no job by then, and one that nothing links to is forgotten.
    const gone = await read({ ...WEB, 'careers/night-pilot': { kind: 'gone' } }, { last, now });
    expect(gone.titles).toEqual(['Fleet Planner']);
    expect(gone.came?.others).toEqual({ 'careers/night-pilot': now });
    const careers = page(link('/careers/night-pilot'));
    expect((await read({ ...web, careers }, { last, now: later })).came?.others).toEqual({});
  });

  it('keeps a job whose page can’t be read for a month, and one whose list can’t', async () => {
    const last = await readBefore();
    const web = { ...WEB, 'careers/night-pilot': REFUSED };
    const refused = await read(web, { last, now: NOW + 14 * DAY });
    expect(refused.came?.jobs['careers/night-pilot']?.readAt).toBe(NOW);
    expect(refused.came?.others).toEqual({ 'careers/night-pilot': NOW + 14 * DAY });
    for (const [days, titles] of [
      [29, ['Night Pilot', 'Fleet Planner']],
      [30, ['Fleet Planner']],
    ] as const) {
      const then = await read(web, { last: refused.came, now: NOW + days * DAY });
      expect(then.titles?.toSorted()).toEqual(titles.toSorted());
    }

    const on = {
      careers: { pages: ['careers/night-pilot'], readAt: NOW },
      jobs: { pages: ['careers/fleet-planner'], readAt: NOW },
    };
    const some = { careers: page(link('/careers/night-pilot')), jobs: REFUSED };
    const left = async (more: object, now = later) =>
      (await read({ ...some, ...more }, { last: { ...last, on }, now })).titles;
    expect(await left({})).toEqual(['Night Pilot', 'Fleet Planner']);
    expect(await left({ jobs: page('') })).toEqual(['Night Pilot']);
    expect(await left({ jobs: { kind: 'gone' } })).toEqual(['Night Pilot']);
    // One that wasn't on the list that can't be read isn't open for that.
    expect(await left({ careers: page(link('/careers/cook')) })).toEqual(['Fleet Planner']);
  });

  it('keeps a list that can’t be read among those it goes by', async () => {
    const web = {
      '': page(link('/careers') + link('/jobs')),
      careers: page(link('/careers/night-pilot')),
      jobs: page(link('/jobs/cook')),
      'careers/night-pilot': job('Night Pilot'),
      'jobs/cook': job('Cook'),
    };
    for (const last of [await readBefore(web), undefined]) {
      const some = await read({ ...web, jobs: REFUSED }, { last, now: later });
      // Where it's not known for one yet, they're all looked for the next time.
      expect(listsOf(some.came)).toEqual(last === undefined ? ['careers'] : ['jobs', 'careers']);
      expect(some.came).not.toHaveProperty('more');
      const { titles } = await read(web, { last: some.came, now: later + DAY });
      expect(titles?.toSorted()).toEqual(['Cook', 'Night Pilot']);
    }
  });

  it('keeps one whose address is like its jobs’ too', async () => {
    const web = {
      ...WEB,
      careers: page(link('/careers/night-pilot') + link('/careers/at-sea')),
      'careers/at-sea': page(link('/careers/cook')),
      'careers/cook': job('Cook'),
    };
    const last = await readBefore(web);
    expect(listsOf(last)).toEqual(['careers', 'careers/at-sea']);
    const some = await read({ ...web, 'careers/at-sea': REFUSED }, { last, now: later });
    expect(some.titles?.toSorted()).toEqual(['Cook', 'Night Pilot']);
    expect(listsOf(some.came).toSorted()).toEqual(['careers', 'careers/at-sea']);
  });

  it('has no job that no list links to, though another’s page always refuses', async () => {
    const names = ['careers/night-pilot', 'careers/fleet-planner', 'careers/cook'];
    const listing = (some: string[]) => ({
      ...{ ...WEB, 'careers/cook': REFUSED },
      careers: page(some.map((name) => link(`/${name}`)).join('')),
    });
    const last = await readBefore(listing(names));
    expect(last.inPart).toBe(true);
    const then = await read(listing(names.slice(1)), { last, now: NOW + DAY });
    expect(then.titles).toEqual(['Fleet Planner']);
  });

  it('has its lists asked for themselves, whatever the way to them does', async () => {
    const [students, graduates] = ['careers/students', 'jobs/graduates'];
    const web = {
      ...WEB,
      '': page(link('/careers') + link(`/${students}`)),
      [students]: page(link(`/${graduates}`)),
      [graduates]: page(link('/jobs/cook')),
      'jobs/cook': job('Cook'),
    };
    const last = await readBefore(web);
    expect(listsOf(last)).toEqual(['careers', graduates]);
    const now = NOW + 14 * DAY;
    for (const way of [
      { [students]: REFUSED },
      { '': REFUSED },
      { '': { kind: 'gone' } } as const,
    ]) {
      const { came } = await read({ ...web, ...way }, { last, now });
      expect(came?.jobs).toHaveProperty(['jobs/cook', 'job', 'foundAt'], NOW);
      expect(listsOf(came)).toEqual(expect.arrayContaining(['careers', graduates]));
      // They're looked for from its front page on again as soon as it's read.
      const then = await read(web, { last: came, now: now + DAY });
      expect(then.came?.foundAt).toBe(now + DAY);
    }
    // Once nothing leads to a list, it isn't one of what's open.
    const without = { ...web, [students]: page('') };
    const { titles, came } = await read(without, { last, now });
    expect(titles?.toSorted()).toEqual(['Fleet Planner', 'Night Pilot']);
    expect(listsOf(came)).toEqual(['careers']);
  });

  it('goes by a list that can’t be read for a month, whatever it had', async () => {
    const last = await readBefore();
    // Another has one of its jobs too.
    const jobs = { pages: ['careers/night-pilot', 'jobs/cook'], readAt: NOW };
    const onBoth = { ...last, on: { ...last.on, jobs } };
    const on = async (days: number, web = {}) => {
      const now = NOW + days * DAY;
      return (await read({ ...WEB, jobs: REFUSED, ...web }, { last: onBoth, now })).came?.on;
    };
    // It's as old as it was.
    expect(await on(2)).toMatchObject({ careers: { readAt: later }, jobs });
    expect(await on(29)).toHaveProperty('jobs', jobs);
    expect(Object.keys((await on(30)) ?? {})).toEqual(['careers']);
    expect(Object.keys((await on(2, { jobs: { kind: 'gone' } })) ?? {})).toEqual(['careers']);
  });

  it('lets a list go that refuses for good, and with it the others that nothing leads to', async () => {
    const [jobs, boats] = ['jobs', 'jobs/on-boats'];
    const web = {
      '': page(link('/jobs') + link(`/${boats}`)),
      [jobs]: page(link('/jobs/night-pilot') + link('/jobs/fleet-planner')),
      [boats]: page(link('/jobs/cook')),
      'jobs/night-pilot': job('Night Pilot'),
      'jobs/fleet-planner': job('Fleet Planner'),
      'jobs/cook': job('Cook'),
    };
    const first = await readBefore({ ...web, [jobs]: page(link('/jobs/night-pilot')) });
    const { came } = await read(web, { last: first, now: NOW + 5 * DAY });
    // Its front page leads to neither from then on.
    const then = { ...web, '': page(link('/careers')), careers: page(''), [jobs]: REFUSED };
    const kept: string[][] = [];
    let last = came;
    for (const day of [6, 30, 31, 35, 36]) {
      last = (await read(then, { last, now: NOW + day * DAY })).came;
      kept.push(listsOf(last));
      if (day !== 31) continue;
      // Where it can be read again by then, so are the jobs that had been given up on.
      const { titles } = await read(web, { last, now: NOW + 32 * DAY });
      expect(titles).toContain('Night Pilot');
    }
    expect(kept).toEqual([[jobs, boats], [jobs, boats], [jobs, boats], [boats], []]);
  });

  it('goes by where a list has moved to, though its old address refuses', async () => {
    const names = ['careers/night-pilot', 'careers/fleet-planner'];
    const list = page([...names, 'careers/our/boats'].map((name) => link(`/${name}`)).join(''));
    const last = await readBefore({ ...WEB, careers: list });
    expect(last.on).toEqual({ careers: { pages: names, readAt: NOW } });
    const moved = { ...WEB, '': page(link('/jobs')), jobs: list, careers: REFUSED };
    const { came, titles } = await read(moved, { last, now: later });
    expect(titles?.toSorted()).toEqual(['Fleet Planner', 'Night Pilot']);
    expect(listsOf(came)).toEqual(['jobs']);
    const then = await read(moved, { last: came, now: later + DAY });
    expect(then.asked).not.toContain('careers');
    expect(then.came?.foundAt).toBe(later + DAY);
  });

  it('is looked for from its front page on again where a page on the way refused', async () => {
    const web = {
      ...WEB,
      careers: page(link('/careers/night-pilot') + link('/jobs/all')),
      'jobs/all': page(link('/careers/night-pilot') + link('/careers/cook')),
      'careers/cook': job('Cook'),
    };
    const now = NOW + 14 * DAY;
    for (const last of [await readBefore(web), undefined]) {
      const some = await read({ ...web, careers: REFUSED }, { last, now });
      expect(some.came).toMatchObject({ foundAt: now, inPart: true });
      const { titles, came } = await read(web, { last: some.came, now: now + DAY });
      expect(titles?.toSorted()).toEqual(['Cook', 'Night Pilot']);
      expect(listsOf(came)).toEqual(['jobs/all']);
      expect(came?.foundAt).toBe(now + DAY);
      expect(came).not.toHaveProperty('inPart');
    }
    // One that's gone leads nowhere.
    const { came } = await read({ '': page(link('/careers') + link('/jobs')) });
    expect(came).not.toHaveProperty('inPart');
  });
});

describe('a site with more to read than there’s time for', () => {
  /** A site with so many jobs. */
  const withJobs = (many: number): Record<string, Answer> => {
    const names = Array.from({ length: many }, (_, i) => `careers/night-pilot-${String(i)}`);
    return {
      '': FRONT,
      careers: page(names.map((name) => link(`/${name}`)).join('')),
      ...Object.fromEntries(names.map((name) => [name, job('Night Pilot')])),
    };
  };

  /** Reads a site with so many requests, some days after the first time. */
  const readOn = (
    day: number,
    web: Record<string, Answer>,
    last: Linked | undefined,
    requests = 8,
  ) => {
    let left = requests;
    const slow = new Proxy(web, {
      get: (all, name: string) => {
        left -= 1;
        return left < 0 ? LATE : all[name];
      },
    });
    return read(slow, { last, now: NOW + day * DAY });
  };

  it('has a hundred of its pages read, and the rest the next time', async () => {
    const web = withJobs(130);
    const first = await readBefore(web);
    expect(Object.keys(first.jobs)).toHaveLength(100);
    expect(first.more).toBe(true);
    const { came, asked } = await read(web, { last: first, now: NOW + 1 });
    expect(asked).toHaveLength(31);
    expect(Object.keys(came?.jobs ?? {})).toHaveLength(130);
    expect(came).not.toHaveProperty('more');
  });

  it('has no job that isn’t on its lists any more, though it isn’t all read', async () => {
    const [gone, ...names] = Array.from(
      { length: 130 },
      (_, i) => `careers/night-pilot-${String(i)}`,
    );
    const last = await readBefore(withJobs(130));
    expect(last).toMatchObject({ more: true, foundAt: NOW });
    expect(last.jobs).toHaveProperty([gone ?? '']);
    const careers = page(names.map((name) => link(`/${name}`)).join(''));
    const { came } = await read({ ...withJobs(130), careers }, { last, now: NOW + DAY });
    expect(Object.keys(came?.jobs ?? {}).toSorted()).toEqual(names.toSorted());
  });

  it('has the pages first that it was never asked for', async () => {
    const last = await readBefore(withJobs(100));
    const { asked } = await read(withJobs(101), { last, now: NOW + 14 * DAY });
    expect(asked).toHaveLength(102);
    expect(asked).toContain('careers/night-pilot-100');
  });

  it('has what was read by then kept, and is gone on with', async () => {
    for (const why of [OUT_OF_TIME, GIVEN_UP]) {
      const { came } = await read({ ...WEB, 'careers/fleet-planner': { kind: 'failed', why } });
      expect(came).toMatchObject({ more: true, others: {} });
      expect(Object.keys(came?.jobs ?? {})).toEqual(['careers/night-pilot']);
    }
    expect(await read({ '': LATE })).toMatchObject({ why: OUT_OF_TIME });
    const careers = page(link('/careers/night-pilot') + link('/careers/cook'));
    const last = await readBefore();
    const { came } = await read({ ...WEB, careers, 'careers/cook': LATE }, { last });
    expect(came?.more).toBe(true);
    expect(listsOf(came)).toEqual(['careers']);
  });

  it('is gone on with where there was no time for its lists', async () => {
    const { came } = await read({ ...WEB, careers: LATE });
    expect(came).toMatchObject({ more: true, inPart: true, jobs: {} });
    expect((await read(WEB, { last: came })).titles).toEqual(['Night Pilot', 'Fleet Planner']);
    // One that refuses was asked for.
    expect((await read({ ...WEB, careers: REFUSED })).came).not.toHaveProperty('more');
  });

  it('is all read in the end, however little there’s time for at once', async () => {
    const names = Array.from({ length: 6 }, (_, i) => `careers/night-pilot-${String(i)}`);
    const lists = page(link('/careers') + link('/jobs-at-sea') + link('/jobs-by-night'));
    const web: Record<string, Answer> = {
      '': lists,
      careers: page(names.map((name) => link(`/${name}`, 'Night Pilot')).join('')),
      ...Object.fromEntries(names.map((name) => [name, job('Night Pilot')])),
      'jobs-at-sea': page(link('/jobs/cook')),
      'jobs/cook': job('Cook'),
      'jobs-by-night': page(''),
    };
    /** How many of its jobs it has after each run of so many requests. */
    const after = async (requests: number, runs: number) => {
      let last: Linked | undefined;
      const had: number[] = [];
      for (let run = 0; run < runs; run += 1) {
        ({ came: last } = await readOn(run, web, last, requests));
        had.push(Object.keys(last?.jobs ?? {}).length);
      }
      return had;
    };
    expect(await after(6, 4)).toEqual([2, 6, 7, 7]);
    expect(await after(4, 5)).toEqual([0, 2, 4, 6, 7]);
  });

  it('keeps each job a list links to for as long as it takes to read them all', async () => {
    const web = withJobs(60);
    const foundAt = (one: Linked | undefined) =>
      Object.entries(one?.jobs ?? {}).map(([name, { job }]) => [name, job.foundAt] as const);
    let last: Linked | undefined;
    for (let day = 0; day < 70; day += 1) {
      const { came } = await readOn(day, web, last, 3);
      // None goes, to be found again as new.
      expect(foundAt(came)).toEqual(expect.arrayContaining(foundAt(last)));
      last = came;
    }
    expect(Object.keys(last?.jobs ?? {})).toHaveLength(60);
  });

  it('has its lists looked for again after two weeks, however much of them is left to read', async () => {
    const web = {
      ...withJobs(120),
      '': page(link('/careers') + link('/jobs')),
      ...{ jobs: page(link('/jobs/cook')), 'jobs/cook': job('Cook') },
    };
    let { came } = await readOn(0, { ...web, jobs: REFUSED }, undefined);
    expect(came).toMatchObject({ more: true, inPart: true });
    for (let day = 1; day < 14; day += 1) {
      const then = await readOn(day, web, came);
      expect(then.asked).not.toContain('');
      ({ came } = then);
    }
    expect(came).toMatchObject({ more: true, inPart: true, foundAt: NOW });
    ({ came } = await readOn(14, web, came));
    expect(listsOf(came)).toEqual(['careers', 'jobs']);
    expect(came).not.toHaveProperty('inPart');
  });

  it('keeps a job on a list that all of the way there is needed for', async () => {
    const [sea, deep] = ['jobs', 'deep-sea'];
    const web = (many: number) => ({
      ...withJobs(many),
      '': page(link('/careers') + link(`/${sea}`)),
      ...{ [sea]: page(link(`/${deep}`, 'Careers')), [deep]: page(link('/jobs/cook')) },
      'jobs/cook': job('Cook'),
    });
    const first = await readBefore(web(1));
    expect(listsOf(first)).toEqual(['careers', deep]);
    // A page on the way refuses, and there are more jobs than one run has time for.
    const refusing = { ...web(120), [sea]: REFUSED };
    const some = await read(refusing, { last: first, now: NOW + 15 * DAY });
    expect(some.came).toMatchObject({ more: true, inPart: true });
    expect(some.came?.jobs).toHaveProperty(['jobs/cook', 'job', 'foundAt'], NOW);
    expect(listsOf(some.came)).toEqual(['careers', deep]);
    const { came } = await read(web(120), { last: some.came, now: NOW + 16 * DAY });
    expect(came?.jobs).toHaveProperty(['jobs/cook', 'job', 'foundAt'], NOW);
  });

  it('goes by a list whose jobs it hasn’t come to, or that couldn’t be read', async () => {
    const both = page(link('/careers') + link('/jobs-at-sea'));
    const jobs = { 'jobs-at-sea': page(link('/jobs/cook')), 'jobs/cook': job('Cook') };
    const web = { '': both, ...jobs };
    const { came } = await read({ ...withJobs(100), ...web });
    expect(came?.more).toBe(true);
    expect(listsOf(came)).toEqual(['careers', 'jobs-at-sea']);
    expect(came?.jobs).not.toHaveProperty(['jobs/cook']);
    const then = await read({ ...withJobs(100), ...web }, { last: came });
    expect(then.asked).toEqual(['careers', 'jobs-at-sea', 'jobs/cook']);
    expect(then.came?.jobs).toHaveProperty(['jobs/cook']);

    const refusing = await read({ ...WEB, ...web, 'jobs/cook': REFUSED });
    expect(listsOf(refusing.came)).toEqual(['careers', 'jobs-at-sea']);
    // One that has no job, or is gone, isn't one to go by.
    for (const none of [page('<h1>Our crew</h1>'), { kind: 'gone' } as const]) {
      const { came: some } = await read({ ...WEB, ...web, 'jobs/cook': none });
      expect(listsOf(some)).toEqual(['careers']);
    }
  });

  it('is left alone once three pages in a row refused', async () => {
    const web = withJobs(9);
    for (const at of [1, 3, 4, 5]) web[`careers/night-pilot-${String(at)}`] = REFUSED;
    const { came, asked } = await read(web);
    expect(asked).toHaveLength(8);
    expect(Object.keys(came?.jobs ?? {})).toHaveLength(2);
    // Some were never asked for, until they are.
    expect(came && isAskedInPart(came)).toBe(true);
    const then = await read(web, { last: came, now: NOW + DAY });
    expect(then.came && isAskedInPart(then.came)).toBe(false);
  });
});
