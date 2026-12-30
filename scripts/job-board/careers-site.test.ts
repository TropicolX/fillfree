import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { partNamed } from '../../src/job-board/places';
import { boardAsker, GIVEN_UP, OUT_OF_TIME, type Answer, type Asked } from './ask';
import { readSite, type Site } from './careers-site';
import { rulesIn } from './robots';

/* One employer's careers site read, from made-up ones. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 11);
const HOST = 'careers.northwind.example';
const SITE = `https://${HOST}`;

const text = (data: string): Answer => ({ kind: 'answered', data });
const failed = (why = 'HTTP 503'): Answer => ({ kind: 'failed', why });

const pages = (...addresses: string[]) =>
  text(`<urlset>${addresses.map((one) => `<url><loc>${one}</loc></url>`).join('')}</urlset>`);
const files = (...addresses: string[]) =>
  text(
    `<sitemapindex>${addresses.map((one) => `<sitemap><loc>${one}</loc></sitemap>`).join('')}</sitemapindex>`,
  );

/** A job's page, as its data says it. */
const jobPage = (title: string, more: object = {}) =>
  text(
    `<script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      title,
      hiringOrganization: { name: 'Northwind Freight' },
      jobLocation: { address: { addressLocality: 'Haarlem', addressCountry: 'NL' } },
      datePosted: '2027-01-04',
      description: '<h2>You have</h2><p>5 years of Kotlin</p>',
      ...more,
    })}</script>`,
  );
const NO_JOB = text('<title>Our harbour pilots</title>');

/** What there is on the web, by address; there's nothing at any other. */
type Web = Record<string, Answer>;
const NEW: Site = { readAt: 0, triedAt: 0, jobs: {}, others: {}, refused: {} };

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
});

/** Reads the site, and gives what was asked for, in order, and what it has. */
async function read(web: Web, { now = NOW, last = NEW, robots = '' } = {}) {
  const asked: { address: string; what: Asked | undefined; gap: number | undefined }[] = [];
  /** The lists it would ask for again, were they to go unanswered. */
  const insisted: string[] = [];
  /** When it can next be asked, as the pause it asks for goes by. */
  let next = 0;
  const came = await readSite(
    SITE,
    rulesIn(robots, SITE),
    last,
    (address, what, { gap = 0, until = Infinity, once = false } = {}) => {
      if (next >= until) return Promise.resolve(failed(OUT_OF_TIME));
      vi.setSystemTime(Math.max(Date.now(), next));
      next = Date.now() + gap;
      asked.push({ address, what, gap });
      if (what === 'file' && !once) insisted.push(address);
      return Promise.resolve(web[address] ?? { kind: 'gone' });
    },
    now,
  );
  const site = 'why' in came ? undefined : came;
  return {
    came,
    /** What's kept of it, for the next time. */
    last: site ?? last,
    jobs: Object.keys(site?.jobs ?? {}),
    asked,
    insisted,
    addresses: asked.map(({ address }) => address),
  };
}

const MAP = `${SITE}/sitemap.xml`;
const ENGINEER = `${SITE}/jobs/1-software-engineer`;
const DEVELOPER = `${SITE}/jobs/2-backend-developer`;
const PILOT = `${SITE}/jobs/3-harbour-pilot`;
const WEB: Web = {
  [MAP]: pages(ENGINEER, DEVELOPER),
  [ENGINEER]: jobPage('Software Engineer'),
  [DEVELOPER]: jobPage('Backend Developer'),
};
/**
 * Reads the site as it's really asked, by the lists its robots.txt names: a host is left alone once
 * too much goes unanswered. What isn't on the web fails.
 */
async function reallyAsked(
  web: Web,
  lists: string[],
  { now = NOW, last = NEW } = {},
): Promise<Site> {
  vi.setSystemTime(now);
  const ask = boardAsker((address) => {
    const answer = web[new Request(address).url];
    const body = answer?.kind === 'answered' ? String(answer.data) : undefined;
    return Promise.resolve(new Response(body, { status: body === undefined ? 500 : 200 }));
  });
  const robots = lists.map((list) => `Sitemap: ${list}`).join('\n');
  const came = readSite(SITE, rulesIn(robots, SITE), last, ask, now);
  await vi.runAllTimersAsync();
  const site = await came;
  return 'why' in site ? last : site;
}
/** So many pages that look like jobs'. */
const many = (length: number, folder = 'jobs') =>
  Array.from({ length }, (_, i) => `${SITE}/${folder}/${String(i)}-software-engineer`);
const all = (addresses: string[], page: (i: number) => Answer): Web =>
  Object.fromEntries(addresses.map((address, i) => [address, page(i)]));

describe('an employer’s careers site', () => {
  it('is read by its list, then each job’s page', async () => {
    const { came, asked } = await read({
      ...WEB,
      [MAP]: pages(`${SITE}/`, ENGINEER, PILOT),
      [PILOT]: jobPage('Harbour Pilot'),
    });
    expect(asked).toEqual([
      { address: MAP, what: 'file', gap: 0 },
      { address: ENGINEER, what: 'page', gap: 0 },
      { address: PILOT, what: 'page', gap: 0 },
    ]);
    expect(came).not.toHaveProperty('more');
    expect(came).toMatchObject({
      host: HOST,
      readAt: NOW,
      triedAt: NOW,
      others: {},
      jobs: {
        'jobs/1-software-engineer': {
          company: 'Northwind Freight',
          readAt: NOW,
          job: {
            job: 'jobs/1-software-engineer',
            title: 'Software Engineer',
            places: ['Haarlem, Netherlands'],
            countries: ['NL'],
            postedAt: Date.parse('2027-01-04'),
            foundAt: NOW,
            asks: { years: 5 },
          },
        },
        'jobs/3-harbour-pilot': { job: { title: 'Harbour Pilot' } },
      },
    });
  });

  it('is read by a list it keeps elsewhere, which its own rules aren’t about', async () => {
    const elsewhere = 'https://files.northwind.example/lists/1.xml';
    const robots = `User-agent: *\nDisallow: /lists/\nSitemap: ${elsewhere}`;
    expect((await read({ ...WEB, [elsewhere]: pages(ENGINEER) }, { robots })).jobs).toHaveLength(1);
  });

  it('is read through the lists its robots.txt names, and those they lead to', async () => {
    const { jobs, addresses } = await read(
      {
        ...WEB,
        [`${SITE}/all.xml`]: files(`${SITE}/news.xml`, `${SITE}/jobs.xml`, `${SITE}/all.xml`),
        [`${SITE}/jobs.xml`]: pages(ENGINEER.replace('https:', 'http:')),
      },
      { robots: `Sitemap: ${SITE}/all.xml\nSitemap: ${SITE}/places.xml` },
    );
    expect(jobs).toEqual(['jobs/1-software-engineer']);
    // The one that says jobs comes before those already waiting.
    expect(addresses.slice(0, 4)).toEqual(
      ['all', 'jobs', 'places', 'news'].map((name) => `${SITE}/${name}.xml`),
    );
  });

  it('is asked for nothing it asks programs to leave, at the pause it asks for', async () => {
    const drafts = `${SITE}/drafts/software-engineer`;
    const { asked } = await read(
      { ...WEB, [MAP]: pages(ENGINEER, drafts), [drafts]: jobPage('Software Engineer') },
      {
        robots: `User-agent: *\nCrawl-delay: 5\nDisallow: /drafts\nDisallow: /old.xml\nSitemap: ${MAP}\nSitemap: ${SITE}/old.xml`,
      },
    );
    expect(asked).toEqual([
      { address: MAP, what: 'file', gap: 5000 },
      { address: ENGINEER, what: 'page', gap: 5000 },
    ]);
  });

  it('is only what’s on it: a page of another site is another’s', async () => {
    const elsewhere = 'https://jobs.elsewhere.example/1-software-engineer';
    expect((await read({ [MAP]: pages(elsewhere) })).came).toEqual({
      why: 'no list of its pages',
      lists: [],
    });
  });

  it('is asked for sixteen lists at most, and not taken to be whole by them', async () => {
    const { last } = await read(WEB);
    const lists = Array.from({ length: 20 }, (_, i) => `${SITE}/${String(i)}.xml`);
    const web = { [MAP]: files(...lists), ...all(lists, () => pages(ENGINEER)) };
    const { addresses, jobs } = await read({ ...WEB, ...web }, { last });
    expect(addresses.filter((address) => address.endsWith('.xml'))).toHaveLength(16);
    expect(jobs).toHaveLength(2);
  });

  it.each([0, 1])(
    'is read by the list after five that fail, with %i before them',
    async (before) => {
      const bad = [1, 2, 3, 4, 5].map((name) => `${SITE}/${String(name)}.xml`);
      const first = [`${SITE}/0.xml`].slice(0, before);
      const web = { ...WEB, [`${SITE}/0.xml`]: pages(ENGINEER) };
      const { jobs } = await reallyAsked(web, [...first, ...bad, MAP]);
      expect(Object.keys(jobs)).toEqual(['jobs/1-software-engineer', 'jobs/2-backend-developer']);
    },
  );

  it('is asked for a list again and again only where it has none to go by without it', async () => {
    const [first = '', second = ''] = ['a', 'b'].map((name) => `${SITE}/${name}.xml`);
    const robots = `Sitemap: ${first}\nSitemap: ${second}`;
    expect((await read(WEB)).insisted).toEqual([MAP]);
    expect((await read({ ...WEB, [first]: failed() }, { robots })).insisted).toEqual([second]);
    const web = { ...WEB, [first]: pages(ENGINEER) };
    expect((await read(web, { robots })).insisted).toEqual([]);
  });
});

describe('a careers site with more lists than there’s time for', () => {
  /** So many lists, each with one job of its own. */
  const some = (length: number, folder = 'lists') =>
    Array.from({ length }, (_, i) => `${SITE}/${folder}/${String(i)}.xml`);
  const jobIn = (list: string) => list.replace('.xml', '-software-engineer');
  const listed = (lists: string[]): Web => ({
    ...Object.fromEntries(lists.map((list) => [list, pages(jobIn(list))])),
    ...Object.fromEntries(lists.map((list) => [jobIn(list), jobPage(jobIn(list))])),
  });
  const listsIn = (addresses: string[]) => addresses.filter((address) => address.endsWith('.xml'));
  /** Reads it so many times, a day apart, and gives what came of each. */
  async function readDaily(times: number, web: Web, robots = '') {
    const runs = [await read(web, { robots })];
    for (let day = 1; day < times; day += 1) {
      const last = runs.at(-1)?.last;
      runs.push(await read(web, { robots, now: NOW + day * DAY, ...(last && { last }) }));
    }
    return runs;
  }

  it('is read by the others the next times, and has all of its jobs in the end', async () => {
    const lists = some(40);
    const web = { [MAP]: files(...lists), ...listed(lists) };
    const runs = await readDaily(5, web);
    expect(runs.map(({ jobs }) => jobs.length)).toEqual([15, 23, 31, 39, 40]);
    expect(runs.map(({ addresses }) => listsIn(addresses).length)).toEqual([16, 16, 16, 16, 16]);
    // The ones left go first, by turns with those that are likeliest to have what’s new.
    const [, second] = runs;
    const theirs = listsIn(second?.addresses ?? []);
    expect(theirs.slice(0, 5)).toEqual([lists[15], MAP, lists[16], lists[0], lists[17]]);
    expect(second?.last.lists).toEqual([...lists.slice(23), ...lists.slice(7, 15)]);
  });

  it('is taken to be whole again once a run reads them all', async () => {
    const lists = some(17);
    const { last } = await read({ [MAP]: files(...lists), ...listed(lists) });
    expect(last.lists).toEqual(lists.slice(15));
    const [one = ''] = lists;
    const next = await read({ [MAP]: files(...lists.slice(15)), ...listed(lists) }, { last });
    expect(next.last).not.toHaveProperty('lists');
    expect(next.jobs).toHaveLength(2);
    expect(next.jobs).not.toContain(jobIn(one).slice(SITE.length + 1));
  });

  it('is read by the lists of a list that’s the last there’s time for', async () => {
    const first = some(15);
    const inner = some(3, 'more');
    const last = `${SITE}/last.xml`;
    const web = { [last]: files(...inner), ...listed([...first, ...inner]) };
    const robots = [...first, last].map((list) => `Sitemap: ${list}`).join('\n');
    const runs = await readDaily(2, web, robots);
    expect(runs.map(({ jobs }) => jobs.length)).toEqual([15, 18]);
  });

  it('is asked again for the one its pauses left no time for', async () => {
    const lists = some(12);
    const web = { [MAP]: files(...lists), ...listed(lists) };
    const runs = await readDaily(2, web, 'User-agent: *\nCrawl-delay: 60');
    expect(runs.map(({ addresses }) => listsIn(addresses).length)).toEqual([10, 10]);
    expect(runs[0]?.last.lists).toEqual(lists.slice(9));
    expect(runs[1]?.jobs).toHaveLength(12);
  });

  it('is read a list at a time where there’s no time for two', async () => {
    const lists = some(2);
    const web = { [MAP]: files(...lists), ...listed(lists) };
    const runs = await readDaily(4, web, 'User-agent: *\nCrawl-delay: 600');
    expect(runs.map(({ addresses }) => listsIn(addresses))).toEqual([
      [MAP],
      [lists[0]],
      [lists[1]],
      [MAP],
    ]);
    expect(runs[3]?.jobs).toHaveLength(2);
  });

  it('is gone on with where those it read had no pages, unless it could read none', async () => {
    const lists = some(20);
    const late = lists.slice(16);
    const empty = all(lists.slice(0, 16), () => failed());
    const [, second] = await readDaily(2, { [MAP]: files(...lists), ...empty, ...listed(late) });
    expect(second?.jobs).toHaveLength(4);
  });

  it('is gone on with also where all it had time for failed', async () => {
    const lists = some(20);
    const late = lists.slice(16);
    const web = { ...all(lists.slice(0, 16), () => failed()), ...listed(late) };
    const robots = lists.map((list) => `Sitemap: ${list}`).join('\n');
    const { came } = await read(web, { robots });
    expect(came).toEqual({ why: 'HTTP 503', lists: late });
    const next = await read(web, { robots, last: { ...NEW, lists: late } });
    expect(next.jobs).toHaveLength(4);
  });

  it('is read by the ones left also where nothing names them any more', async () => {
    const lists = some(20);
    const { last } = await read({ [MAP]: files(...lists), ...listed(lists) });
    const { addresses } = await read({ [MAP]: files(), ...listed(lists) }, { last });
    expect(listsIn(addresses)).toEqual([lists[15], MAP, ...lists.slice(16)]);
  });

  it('is asked for one left again and again only where it’s the one there is', async () => {
    const last = { ...NEW, lists: some(1) };
    expect((await read({}, { last })).insisted).toEqual([MAP]);
    expect((await read({}, { last: { ...NEW, lists: [MAP] } })).insisted).toEqual([MAP]);
  });

  it('says why its list failed, or that there was no time to ask', async () => {
    const robots = [...some(2).map((list) => `Sitemap: ${list}`), 'User-agent: *'].join('\n');
    const web = all(some(2), () => failed());
    const { came } = await read(web, { robots: `${robots}\nCrawl-delay: 600` });
    expect(came).toEqual({ why: 'HTTP 503', lists: some(2).slice(1) });
    expect((await read({ [MAP]: failed() })).came).toStrictEqual({ why: 'HTTP 503', lists: [] });
    const late = () => Promise.resolve(failed(OUT_OF_TIME));
    const site = readSite(SITE, rulesIn('', SITE), NEW, late, NOW);
    expect(await site).toStrictEqual({ why: OUT_OF_TIME });
  });

  it.each([
    ['de', 'en'],
    ['en', 'de'],
  ])('has a job once where %s and %s have a list each, read on other days', async (...both) => {
    const [first, second] = both.map((language) => `${SITE}/${language}.xml`);
    const page = (language: string) => `${SITE}/${language}/jobs/1-software-engineer`;
    const web = {
      ...all([page('en')], () => jobPage('Software Engineer')),
      ...all([page('de')], () => jobPage('Softwareentwickler')),
      ...Object.fromEntries(both.map((one) => [`${SITE}/${one}.xml`, pages(page(one))])),
    };
    const { last } = await read({ ...web, [MAP]: files(first ?? '') });
    // Its other list is now the only one there’s time for.
    const others = some(20);
    const later = { ...web, ...all(others, () => pages()), [MAP]: files(...others) };
    const { jobs, addresses } = await read(later, { last: { ...last, lists: [second ?? ''] } });
    expect(addresses).toContain(second);
    expect(jobs).toEqual([`${both[0]}/jobs/1-software-engineer`]);
  });

  it('isn’t asked again for a job that has closed, or that programs are to leave now', async () => {
    const { last } = await read({
      ...WEB,
      [ENGINEER]: jobPage('Software Engineer', { validThrough: '2027-01-12' }),
    });
    const later = { [MAP]: files(...some(20)), ...all(some(20), () => pages()) };
    const now = NOW + 20 * DAY;
    const { addresses } = await read({ ...WEB, ...later }, { now, last });
    expect(addresses).not.toContain(ENGINEER);
    expect(addresses).toContain(DEVELOPER);
    const robots = 'User-agent: *\nDisallow: /jobs/2';
    const left = await read({ ...WEB, ...later }, { now, last, robots });
    expect(left.addresses).not.toContain(DEVELOPER);
    expect(left.jobs).toEqual([]);
  });

  it('isn’t asked for one it has since asked programs to leave', async () => {
    const lists = some(18);
    const web = { [MAP]: files(...lists), ...listed(lists) };
    const { last } = await read(web);
    const robots = 'User-agent: *\nDisallow: /lists/16.xml';
    const { addresses, last: next } = await read(web, { last, robots });
    expect(listsIn(addresses)).toContain(lists[17]);
    expect([...addresses, ...(next.lists ?? [])]).not.toContain(lists[16]);
  });

  it('keeps no more than five hundred of them for later', async () => {
    const { last } = await read({ [MAP]: files(...some(600)), ...listed(some(1)) });
    expect(last.lists).toHaveLength(500);
  });
});

describe('a page of a careers site', () => {
  it('is kept as open to a part of the world where its page names every country there', async () => {
    const names = [...(partNamed('apac') ?? []), 'KE'].map((name) => ({ name }));
    const remote = { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: names };
    const { last } = await read({ ...WEB, [DEVELOPER]: jobPage('Backend Developer', remote) });
    expect(last.jobs['jobs/2-backend-developer']?.job).toMatchObject({
      places: ['Remote (Asia-Pacific, Kenya)'],
      countries: ['KE'],
      regions: ['apac'],
      remote: true,
    });
    expect(last.jobs['jobs/1-software-engineer']?.job.regions).toEqual([]);
  });

  it('is kept only where its data says it’s an open job, and whose', async () => {
    const at = (name: string) => `${SITE}/jobs/${name}-software-engineer`;
    const web = {
      [MAP]: pages(at('1'), at('2'), at('3'), at('4'), at('5')),
      [at('1')]: jobPage('Software Engineer', { validThrough: '2027-02-01' }),
      [at('2')]: NO_JOB,
      [at('3')]: { kind: 'gone' as const },
      [at('4')]: jobPage('Software Engineer', { validThrough: '2027-01-05' }),
      [at('5')]: jobPage('Backend Developer', { hiringOrganization: undefined }),
    };
    const { last, jobs } = await read(web);
    expect(jobs).toEqual(['jobs/1-software-engineer']);
    const was = Object.values(last.others).map((other) => other.was);
    expect(was).toEqual(['no job', 'gone', 'not one to keep', 'not one to keep']);
    // The others aren't asked for again for a month.
    expect((await read(web, { now: NOW + DAY, last })).addresses).toEqual([MAP]);
    expect((await read(web, { now: NOW + 31 * DAY, last })).addresses).toContain(at('2'));
  });

  it('has a job where the address of its page says, on SAP’s system', async () => {
    const page = `${SITE}/job/Reno-Harbour-Pilot-NV-89501/1234567890/`;
    const { last } = await read({
      [MAP]: pages(page),
      [page]: text(`<title>Harbour Pilot Job Details | Northwind Freight</title>
        <meta property="og:title" content="Harbour Pilot">
        <div class="jobDisplayShell" itemscope itemtype="http://schema.org/JobPosting">
        <p>Bring ships in.</p></div>`),
    });
    expect(Object.values(last.jobs)).toMatchObject([
      { company: 'Northwind Freight', job: { places: ['Reno, NV, United States'] } },
    ]);
  });

  it.each([
    ['job/Kelpwick-Harbour-Pilot-KW1-4GG/1234567890/', 'no job', '2026-12-20', true],
    ['kelpline/job/Harbour-Pilot/15514-en_GB', 'not one to keep', '2026-12-20', true],
    ['job/Kelpwick-Harbour-Pilot-KW1-4GG/1234567890/', 'no job', '2027-01-02', false],
    ['job/Kelpwick-Harbour-Pilot-KW1-4GG/1234567890/', 'gone', '2026-12-20', false],
    ['job/Kelpwick-Harbour-Pilot-KW1-4GG/1234567890/', 'the same', '2026-12-20', false],
    ['jobs/Harbour-Pilot/1234567890/', 'no job', '2026-12-20', false],
    ['findajob/Harbour-Pilot/1234567890/', 'no job', '2026-12-20', false],
    ['job/Harbour-Pilot/1234567890/apply', 'no job', '2026-12-20', false],
    ['job/Harbour-Pilot/2026', 'no job', '2026-12-20', false],
  ] as const)(
    'at %s, with %s when it was read on %s, is read again before its month: %s',
    async (name, was, day, isAgain) => {
      const { last } = await read(WEB);
      const of = was === 'the same' && { of: 'jobs/1-software-engineer' };
      last.others[name] = { seenAt: Date.parse(day), was, ...of };
      const { addresses } = await read(
        { ...WEB, [MAP]: pages(ENGINEER, `${SITE}/${name}`) },
        { last },
      );
      expect(addresses.includes(`${SITE}/${name}`)).toBe(isAgain);
    },
  );

  it('is asked for once, whichever languages it’s in', async () => {
    const versions = ['de/de', 'us/en'].map((one) => `${SITE}/${one}/job/R7/Software-Engineer`);
    const web = {
      [MAP]: pages(...versions),
      ...all(versions, () => jobPage('Software Engineer')),
    };
    const { last, addresses } = await read(web);
    expect(addresses).toEqual([MAP, versions[1]]);
    // Nor once there's a better one.
    const first = `${SITE}/en/job/R7/Software-Engineer`;
    const more = { ...web, [MAP]: pages(first, ...versions) };
    expect((await read(more, { now: NOW + DAY, last })).addresses).toEqual([MAP]);
  });

  it('isn’t asked for in another language where it had no job to keep', async () => {
    const [german = '', english = ''] = ['de/de', 'us/en'].map(
      (one) => `${SITE}/${one}/job/R7/Software-Engineer`,
    );
    const { last } = await read({ [MAP]: pages(german), [german]: NO_JOB });
    const web = { [MAP]: pages(german, english) };
    expect((await read(web, { now: NOW + DAY, last })).addresses).toEqual([MAP]);
  });

  it.each(['R7', 'R8'])(
    'is asked for in another language, by %s there, where the English one refused',
    async (id) => {
      const english = `${SITE}/us/en/job/R7/Software-Engineer`;
      const german = `${SITE}/de/de/job/${id}/Software-Engineer`;
      const web = {
        [MAP]: pages(english, german),
        [english]: failed('HTTP 500'),
        [german]: jobPage('Software Engineer'),
      };
      const { last, jobs } = await read(web);
      expect(jobs).toEqual([]);
      const next = await read(web, { now: NOW + DAY, last });
      expect(next.jobs).toEqual([`de/de/job/${id}/Software-Engineer`]);
      // One that's known stays, whatever it answers for a while.
      const later = { now: NOW + 15 * DAY, last: next.last };
      const refusing = { ...web, [german]: failed('HTTP 500') };
      expect((await read(refusing, later)).jobs).toEqual(next.jobs);
    },
  );

  it('is another job where it’s open to as many countries, but not the same ones', async () => {
    const remoteIn = (part: string) => ({
      jobLocationType: 'TELECOMMUTE',
      applicantLocationRequirements: [...(partNamed(part) ?? [])]
        .slice(0, 21)
        .map((name) => ({ name })),
    });
    const { last, jobs } = await read({
      ...WEB,
      [ENGINEER]: jobPage('Software Engineer', remoteIn('latam')),
      [DEVELOPER]: jobPage('Software Engineer', remoteIn('eu')),
    });
    expect(jobs).toHaveLength(2);
    const places = Object.values(last.jobs).map(({ job }) => job.places);
    expect(places).toEqual([['Remote (21 countries)'], ['Remote (21 countries)']]);
  });

  it('is one job with another that says the same', async () => {
    const again = `${SITE}/stellen/1-softwareentwickler`;
    const web = {
      ...WEB,
      [MAP]: pages(ENGINEER, again, DEVELOPER),
      [again]: jobPage('Software Engineer'),
    };
    const { last, jobs } = await read(web);
    expect(jobs).toEqual(['jobs/1-software-engineer', 'jobs/2-backend-developer']);
    // And it isn't read again only to say so.
    expect((await read(web, { now: NOW + DAY, last })).addresses).toEqual([MAP]);
    // One that's new says the same as a job already known.
    const late = `${SITE}/jobs/9-software-engineer`;
    const next = { ...web, [MAP]: pages(late, ENGINEER, DEVELOPER), [late]: web[again] };
    expect((await read(next, { now: NOW + DAY, last })).jobs).toEqual(jobs);
  });

  it('waits for the next time once five of its kind were no job’s', async () => {
    const posts = many(9, 'blog');
    const web = { ...WEB, [MAP]: pages(...posts, ENGINEER), ...all(posts, () => NO_JOB) };
    const { last, jobs, addresses } = await read(web);
    expect(addresses).toEqual([MAP, ENGINEER, ...posts.slice(0, 5)]);
    expect(jobs).toEqual(['jobs/1-software-engineer']);
    const next = await read(web, { now: NOW + DAY, last });
    expect(next.addresses).toEqual([MAP, ...posts.slice(5)]);
    const third = await read(web, { now: NOW + 2 * DAY, last: next.last });
    expect(third.addresses).toEqual([MAP]);
  });

  it('waits for the next time once forty in a row were no job’s, of whatever kinds', async () => {
    // Each in a folder of its own name, so no two are of one kind.
    const names = Array.from({ length: 60 }, (_, i) => `${SITE}/${'k'.repeat(i + 1)}/harbour`);
    const web = {
      [MAP]: pages(...names.slice(0, 30), ENGINEER, ...names.slice(30)),
      ...all(names, () => NO_JOB),
      [ENGINEER]: jobPage('Software Engineer'),
    };
    const { last, addresses } = await read(web);
    expect(addresses).toEqual([MAP, ENGINEER, ...names.slice(0, 40)]);
    expect(last).not.toHaveProperty('more');
    const next = await read(web, { now: NOW + DAY, last });
    expect(next.addresses).toEqual([MAP, ...names.slice(40)]);
    // They're no longer in a row with a job between them.
    const between = { ...web, [names[30] ?? '']: jobPage('Harbour Pilot') };
    expect((await read(between)).addresses).toEqual([MAP, ENGINEER, ...names]);
  });

  it('comes first where it’s of a kind the site is known to have its jobs on', async () => {
    const [cook, diver] = [`${SITE}/crew/1-cook`, `${SITE}/crew/2-diver`];
    const web = { [cook]: jobPage('Cook'), [diver]: jobPage('Diver'), [PILOT]: jobPage('Pilot') };
    const { last } = await read({ ...web, [MAP]: pages(cook) });
    const next = { ...web, [MAP]: pages(PILOT, cook, diver) };
    const { addresses } = await read(next, { now: NOW + DAY, last });
    expect(addresses).toEqual([MAP, diver, PILOT]);
  });

  it('is read again where only software jobs were kept when it was last read', async () => {
    const last = { ...NEW, others: { 'jobs/3-harbour-pilot': { seenAt: NOW } } };
    const web = { [MAP]: pages(PILOT), [PILOT]: jobPage('Harbour Pilot') };
    expect((await read(web, { now: NOW + DAY, last })).jobs).toEqual(['jobs/3-harbour-pilot']);
  });

  it.each([
    { others: 'had no job', length: 30, page: NO_JOB },
    { others: 'refuse', length: 20, page: failed('HTTP 500') },
  ])('gets its turn, however many of its kind before it $others', async ({ length, page }) => {
    const others = many(length);
    const last = `${SITE}/jobs/9999-software-engineer`;
    const web = {
      ...all(others, () => page),
      [MAP]: pages(...others, last),
      [last]: jobPage('Software Engineer'),
    };
    let site = await read(web);
    // By the week, the first ones can be looked at again before the last one’s turn comes.
    for (let week = 1; week <= 6; week += 1) {
      expect(site.jobs).toEqual([]);
      const now = NOW + week * 7 * DAY;
      vi.setSystemTime(now);
      site = await read(web, { now, last: site.last });
    }
    expect(site.jobs).toEqual(['jobs/9999-software-engineer']);
  });

  it('is looked at where those of its kind were jobs’ that closed, or gone', async () => {
    const some = many(20);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => {
        // One that's gone can lead to another page, or to itself with a slash at its end.
        if (i < 6) return { ...NO_JOB, from: `${SITE}/search` };
        if (i < 7) return { ...jobPage('Software Engineer'), from: `${some[i] ?? ''}/` };
        const closed = i < 13 && { validThrough: '2027-01-05' };
        return jobPage(`Software Engineer ${String(i)}`, { ...closed });
      }),
    };
    const { last, jobs, asked } = await read(web);
    expect([asked.length, jobs.length]).toEqual([21, 8]);
    expect(Object.values(last.others).filter(({ was }) => was === 'gone')).toHaveLength(6);
  });

  it('counts as none of its kind where it only led to itself, written otherwise', async () => {
    const some = many(9);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => ({ ...NO_JOB, from: `${some[i] ?? ''}/` })),
    };
    expect((await read(web)).addresses).toHaveLength(6);
  });

  it('is looked at where one of its kind was a job’s, whatever the others were', async () => {
    const some = many(9);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => (i === 2 ? jobPage('Software Engineer') : NO_JOB)),
    };
    const { last, addresses } = await read(web);
    expect(addresses).toHaveLength(10);
    // The next time too, though that one isn't listed any more.
    const added = many(17).slice(9);
    const later = { [MAP]: pages(...added), ...all(added, () => NO_JOB) };
    const next = await read(later, { now: NOW + DAY, last });
    expect(next.addresses).toEqual([MAP, ...added]);
  });
});

describe('a job with a second page', () => {
  const again = `${SITE}/jobs/9-software-engineer`;
  const web = { ...WEB, [again]: jobPage('Software Engineer'), [MAP]: pages(ENGINEER, again) };
  const both = ['jobs/1-software-engineer', 'jobs/9-software-engineer'];

  it('is kept by that one once the first isn’t listed', async () => {
    const { last, jobs } = await read(web);
    expect(jobs).toEqual(both.slice(0, 1));
    const next = await read({ ...web, [MAP]: pages(again) }, { now: NOW + DAY, last });
    expect(next.jobs).toEqual(both.slice(1));
  });

  it.each([
    ['is gone', { kind: 'gone' } as const, both.slice(1)],
    ['is another job’s', jobPage('Data Engineer'), both],
  ])('is kept by that one once the first %s', async (_, first, kept) => {
    const { last } = await read({ ...web, [MAP]: pages(ENGINEER) });
    // The new one is read before the first is looked at again.
    const now = NOW + 15 * DAY;
    const next = await read({ ...web, [ENGINEER]: first }, { now, last });
    expect(next.addresses).toEqual([MAP, again, ENGINEER]);
    expect(next.last.more).toBe(true);
    const third = await read({ ...web, [ENGINEER]: first }, { now, last: next.last });
    expect(third.jobs.toSorted()).toEqual(kept);
    expect(third.last).not.toHaveProperty('more');
  });

  it('isn’t asked for that again while the first says the same', async () => {
    const { last } = await read(web);
    const next = await read(web, { now: NOW + 15 * DAY, last });
    expect(next.addresses).toEqual([MAP, ENGINEER]);
    const third = await read(web, { now: NOW + 16 * DAY, last: next.last });
    expect(third.addresses).toEqual([MAP]);
  });

  it('is asked for that alone once the first is gone', async () => {
    const other = `${SITE}/jobs/3-software-engineer`;
    const more = { ...web, [other]: NO_JOB, [MAP]: pages(ENGINEER, again, other) };
    const { last } = await read(more);
    const without = { ...more, [ENGINEER]: { kind: 'gone' } as const };
    const now = NOW + 15 * DAY;
    const next = await read(without, { now, last });
    expect((await read(without, { now, last: next.last })).addresses).toEqual([MAP, again]);
  });

  it('is kept by that one where it comes to say what the first did', async () => {
    const { last } = await read({ ...web, [again]: jobPage('Data Engineer') });
    const next = await read(
      { ...web, [ENGINEER]: { kind: 'gone' } },
      { now: NOW + 15 * DAY, last },
    );
    expect(next.jobs).toEqual(both.slice(1));
  });

  it('leaves its other pages to be read, though they’re all the same job', async () => {
    const twins = many(6, 'stellen');
    const { last } = await read({
      ...web,
      ...all(twins, () => jobPage('Software Engineer')),
      [MAP]: pages(ENGINEER, ...twins),
    });
    const only = `${SITE}/stellen/77-data-engineer`;
    const more = {
      ...web,
      [MAP]: pages(ENGINEER, ...twins, only),
      [only]: jobPage('Data Engineer'),
    };
    expect((await read(more, { now: NOW + DAY, last })).jobs).toHaveLength(2);
  });
});

describe('a careers site read again', () => {
  it('looks again at a job it no longer lists, where a list of it is missing', async () => {
    const { last } = await read(WEB);
    const web = { ...WEB, [MAP]: files(`${SITE}/jobs.xml`, `${SITE}/more.xml`) };
    const listing = {
      ...web,
      [`${SITE}/jobs.xml`]: pages(ENGINEER),
      [DEVELOPER]: { kind: 'gone' },
    };
    const next = await read(listing as Web, { now: NOW + 15 * DAY, last });
    expect(next.addresses).toContain(DEVELOPER);
    expect(next.jobs).toEqual(['jobs/1-software-engineer']);
    const kept = await read(listing as Web, {
      now: NOW + 15 * DAY,
      last,
      robots: 'User-agent: *\nDisallow: /jobs/2',
    });
    expect(kept.addresses).not.toContain(DEVELOPER);
    expect(kept.jobs).toEqual(next.jobs);
  });

  it('drops the jobs whose pages couldn’t be read for a month, asked again or not', async () => {
    const some = many(9);
    const { last, jobs } = await read({
      [MAP]: pages(...some),
      ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)),
    });
    expect(jobs).toHaveLength(9);
    // The first is open still, and the others refuse: three of them in a row are enough in a run.
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => (i === 0 ? jobPage('Software Engineer 0') : failed())),
    };
    const next = await read(web, { now: NOW + 29 * DAY, last });
    expect(next.jobs).toHaveLength(9);
    const later = await read(web, { now: NOW + 30 * DAY, last: next.last });
    expect(later.jobs).toEqual(['jobs/0-software-engineer']);
  });

  it('keeps the jobs it had no time to read again after a month, as they were found', async () => {
    const some = many(520);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)),
    };
    const first = await read(web);
    const whole = await read(web, { now: NOW + DAY, last: first.last });
    expect(whole.jobs).toHaveLength(520);
    // Nothing was read for a while, and a run has time for 500.
    const next = await read(web, { now: NOW + 40 * DAY, last: whole.last });
    expect(next.addresses).toHaveLength(501);
    const { last, addresses } = await read(web, { now: NOW + 41 * DAY, last: next.last });
    expect(addresses).toHaveLength(21);
    const found = Object.values(last.jobs).map(({ job: { foundAt = 0 } }) => foundAt - NOW);
    expect(found.toSorted()).toEqual([
      ...Array<number>(500).fill(0),
      ...Array<number>(20).fill(DAY),
    ]);
  });

  it('keeps the jobs that wait for others to have none, as they were found', async () => {
    const some = many(80);
    const page = (i: number) => jobPage(`Software Engineer ${String(i)}`);
    const web = { [MAP]: pages(...some), ...all(some, page) };
    const { last } = await read(web);
    // Nothing was read for a while, and the first forty have closed since.
    const now = { ...web, ...all(some.slice(0, 40), () => NO_JOB) };
    const next = await read(now, { now: NOW + 31 * DAY, last });
    expect(next.addresses).toHaveLength(41);
    expect(next.jobs).toHaveLength(40);
    const later = await read(now, { now: NOW + 32 * DAY, last: next.last });
    expect(later.jobs).toHaveLength(40);
    expect(Object.values(later.last.jobs).map(({ job }) => job.foundAt)).toEqual(
      Array<number>(40).fill(NOW),
    );
  });

  it('is read for new jobs, also where the ones it has can’t all be read again in a month', async () => {
    const some = many(150);
    const web = all(some, (i) => jobPage(`Software Engineer ${String(i)}`));
    let { last } = await read({ ...web, [MAP]: pages(...some) });
    // A run has time for three pages now, and they’ve all waited for a month.
    const now = { ...WEB, ...web, [MAP]: pages(...some, DEVELOPER) };
    const robots = 'User-agent: *\nCrawl-delay: 300';
    const next = await read(now, { now: NOW + 30 * DAY, last, robots });
    expect(next.addresses).toEqual([MAP, some[0], DEVELOPER, some[1]]);
    expect(next.jobs).toHaveLength(151);
    ({ last } = await read(now, { now: NOW + 31 * DAY, last: next.last, robots }));
    expect(Object.keys(last.jobs)).toHaveLength(151);
  });

  it.each([1, 4])(
    'drops all its jobs after a month of failing, as %i of its lists do',
    async (n) => {
      const some = many(8);
      const list = { [MAP]: pages(...some) };
      const web = { ...list, ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)) };
      const lists = [MAP, ...many(n, 'failing')];
      let last = await reallyAsked(web, lists);
      expect(Object.keys(last.jobs)).toHaveLength(8);
      for (const day of [15, 22, 29]) {
        last = await reallyAsked(list, lists, { now: NOW + day * DAY, last });
        // It was asked, and refused: there's nothing to go on with sooner.
        expect(last).not.toHaveProperty('more');
        expect(Object.keys(last.jobs)).toHaveLength(8);
      }
      last = await reallyAsked(list, lists, { now: NOW + 30 * DAY, last });
      expect(last.jobs).toEqual({});
    },
  );

  it('gives up on what refused after a month, also where there’s more to read', async () => {
    const { last } = await read(WEB);
    const added = many(510, 'open');
    const web = {
      [MAP]: pages(ENGINEER, DEVELOPER, ...added),
      [ENGINEER]: failed(),
      [DEVELOPER]: WEB[DEVELOPER] ?? failed(),
      ...all(added, (i) => jobPage(`Data Engineer ${String(i)}`)),
    };
    const next = await read(web, { now: NOW + 30 * DAY, last });
    expect(next.came).toHaveProperty('more');
    expect(next.jobs).toContain('jobs/2-backend-developer');
    expect(next.jobs).not.toContain('jobs/1-software-engineer');
  });

  it('reads a job again before it’s given up on, however many pages refuse', async () => {
    const refusing = many(40);
    const web = {
      ...all(refusing, () => failed()),
      [MAP]: pages(...refusing, DEVELOPER),
      [DEVELOPER]: jobPage('Backend Developer'),
    };
    let { last } = await read(WEB);
    for (let week = 1; week <= 9; week += 1) {
      ({ last } = await read(web, { now: NOW + week * 7 * DAY, last }));
    }
    expect(last.jobs).toHaveProperty(['jobs/2-backend-developer', 'job', 'foundAt'], NOW);
  });

  it('looks again for a page that was gone a month ago, if it’s still listed', async () => {
    const first = await read({ [MAP]: pages(ENGINEER) });
    const next = await read(WEB, { now: NOW + DAY, last: first.last });
    const { last, addresses } = await read(WEB, { now: NOW + 29 * DAY, last: next.last });
    expect([...next.addresses, ...addresses]).not.toContain(ENGINEER);

    const there = await read(WEB, { now: NOW + 31 * DAY, last });
    expect(there.addresses).toContain(ENGINEER);
    // It's a job now, and no longer one of the others.
    expect(there.last.others).toStrictEqual({});

    // One that’s no longer listed is forgotten by then, also where a list can’t be read.
    const unlisted = { ...WEB, [MAP]: pages(DEVELOPER) };
    const robots = `Sitemap: ${MAP}\nSitemap: ${SITE}/news.xml`;
    const forgotten = await read(unlisted, { now: NOW + 31 * DAY, last, robots });
    expect(forgotten.last.others).toStrictEqual({});
  });

  it('is read in another language where the page it knew is gone', async () => {
    const [german = '', dutch = ''] = ['de', 'nl'].map(
      (one) => `${SITE}/${one}/job/R7/Software-Engineer`,
    );
    const { last } = await read({ [MAP]: pages(german) });
    const web = { [MAP]: pages(german, dutch), [dutch]: jobPage('Software Engineer') };
    const next = await read(web, { now: NOW + DAY, last });
    expect(next.jobs).toEqual(['nl/job/R7/Software-Engineer']);
    // And goes on being read there, once the other would be looked at again.
    const later = await read(web, { now: NOW + 31 * DAY, last: next.last });
    expect(later.addresses).toEqual([MAP, dutch]);
  });

  it('is asked only for the jobs that are new, and drops the ones it no longer lists', async () => {
    const { last } = await read(WEB);
    const added = `${SITE}/jobs/3-data-engineer`;
    const web = { ...WEB, [MAP]: pages(DEVELOPER, added), [added]: jobPage('Data Engineer') };
    const next = await read(web, { now: NOW + DAY, last });
    expect(next.addresses).toEqual([MAP, added]);
    expect(Object.values(next.last.jobs).map(({ job }) => [job.title, job.foundAt])).toEqual([
      ['Backend Developer', NOW],
      ['Data Engineer', NOW + DAY],
    ]);
  });

  it('looks at a job again after two weeks, and keeps when it was found', async () => {
    const { last } = await read(WEB);
    const web = { ...WEB, [ENGINEER]: jobPage('Harbour Software Engineer') };
    const next = await read(web, { now: NOW + 15 * DAY, last });
    expect(next.addresses).toEqual([MAP, ENGINEER, DEVELOPER]);
    expect(next.last.jobs['jobs/1-software-engineer']).toMatchObject({
      readAt: NOW + 15 * DAY,
      job: { title: 'Harbour Software Engineer', foundAt: NOW },
    });
  });

  it('drops a job whose page is gone, though it’s still listed', async () => {
    const { last } = await read(WEB);
    const web = { [MAP]: pages(ENGINEER, DEVELOPER), [DEVELOPER]: jobPage('Backend Developer') };
    const next = await read(web, { now: NOW + 15 * DAY, last });
    expect(next.jobs).toEqual(['jobs/2-backend-developer']);
  });

  it('keeps what it had where its list can’t be read whole', async () => {
    const { last } = await read(WEB);
    const web = {
      ...WEB,
      [MAP]: files(`${SITE}/jobs.xml`, `${SITE}/more.xml`),
      [`${SITE}/jobs.xml`]: pages(ENGINEER),
    };
    expect((await read(web, { now: NOW + DAY, last })).jobs).toHaveLength(2);
    const none = await read({ [MAP]: failed() }, { now: NOW + DAY, last });
    expect(none.came).toEqual({ why: 'HTTP 503', lists: [] });
  });

  it('drops a job once its page says it’s closed', async () => {
    const closing = {
      ...WEB,
      [ENGINEER]: jobPage('Software Engineer', { validThrough: '2027-01-12' }),
    };
    const { last } = await read(closing);
    expect((await read(closing, { now: NOW + DAY, last })).jobs).toHaveLength(2);
    expect((await read(closing, { now: NOW + 4 * DAY, last })).jobs).toEqual([
      'jobs/2-backend-developer',
    ]);
  });
});

describe('a careers site with more pages than there’s time for', () => {
  it('goes on from there the next time', async () => {
    const some = many(510);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)),
    };
    const { last, jobs } = await read(web);
    expect(jobs).toHaveLength(500);
    expect(last.more).toBe(true);
    const next = await read(web, { last });
    expect(next.jobs).toHaveLength(510);
    expect(next.addresses).toHaveLength(11);
    expect(next.last).not.toHaveProperty('more');
    expect([last.unasked, next.last.unasked]).toEqual([true, undefined]);
    // Once they're all due again, the longest unread come first: those it hasn't read at all.
    const added = `${SITE}/jobs/999-data-engineer`;
    const later = { ...web, [MAP]: pages(...some, added), [added]: jobPage('Data Engineer') };
    const third = await read(later, { now: NOW + 15 * DAY, last: next.last });
    expect(third.addresses[1]).toBe(added);
  });

  it('is asked for fewer where it asks for long pauses', async () => {
    const some = many(50);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)),
    };
    const robots = 'User-agent: *\nCrawl-delay: 60';
    const { asked, last } = await read(web, { robots });
    // Its list is one of the twenty there's time for.
    expect(asked.filter(({ what }) => what === 'page')).toHaveLength(19);
    expect(last.more).toBe(true);
    const lists = Array.from({ length: 30 }, (_, i) => `${SITE}/${String(i)}.xml`);
    const listing = { [MAP]: files(...lists), ...all(lists, () => pages(...some)) };
    const slow = await read({ ...web, ...listing }, { robots: robots.replace('60', '300') });
    // Half of the time is for its pages, however many lists it has.
    expect(slow.asked.map(({ what }) => what)).toEqual(['file', 'file', 'page', 'page']);
  });

  it('isn’t asked at all where its pauses leave no time for a page', async () => {
    const { came, asked } = await read(WEB, { robots: 'User-agent: *\nCrawl-delay: 601' });
    expect(came).toEqual({ why: 'it asks for longer pauses than there’s time for' });
    expect(asked).toEqual([]);
    const { addresses } = await read(WEB, { robots: 'User-agent: *\nCrawl-delay: 600' });
    expect(addresses).toEqual([MAP, ENGINEER]);
  });

  it('starts with other pages than the ones that refused the last time', async () => {
    const some = many(8);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => (i < 4 ? failed('HTTP 500') : jobPage(`Software Engineer ${String(i)}`))),
    };
    const { last, addresses, jobs } = await read(web);
    expect([addresses.length, jobs]).toEqual([4, []]);
    const next = await read(web, { now: NOW + DAY, last });
    expect(next.jobs).toHaveLength(4);
    // The one it hadn't come to, then those that refused, from the longest ago.
    expect(next.addresses).toEqual([MAP, ...some.slice(3), ...some.slice(0, 3)]);
    // One that answers after all is read as any other.
    const better = {
      ...web,
      [MAP]: pages(...some.slice(1)),
      [some[1] ?? '']: jobPage('Software Engineer 1'),
    };
    const third = await read(better, { now: NOW + 2 * DAY, last: next.last });
    expect(third.jobs).toHaveLength(5);
    const names = some.map((one) => one.slice(SITE.length + 1));
    expect(Object.keys(third.last.refused).toSorted()).toEqual(
      [0, 2, 3].map((which) => names[which]),
    );
    // One that hasn't been asked for since, as it's no longer listed, is forgotten in a month.
    const later = await read(better, { now: NOW + 31 * DAY, last: third.last });
    expect(Object.keys(later.last.refused)).toEqual(names.slice(2, 4));
  });

  it.each([OUT_OF_TIME, GIVEN_UP])(
    'keeps what it read before there was no asking: %s',
    async (why) => {
      const some = many(9);
      const { last, addresses } = await read({
        [MAP]: pages(...some),
        ...all(some, (i) => (i < 2 ? jobPage(`Software Engineer ${String(i)}`) : failed(why))),
      });
      expect(addresses).toHaveLength(4);
      expect(Object.keys(last.jobs)).toHaveLength(2);
      // None of the others was asked for, so none has refused.
      expect(last).toMatchObject({ more: true, refused: {} });
      expect(Object.keys(last.refused)).toEqual([]);
    },
  );

  it.each([
    [OUT_OF_TIME, true],
    [GIVEN_UP, undefined],
  ])('is gone on with after a refusal only where the time was up: %s', async (why, more) => {
    const { last, addresses } = await read({
      ...WEB,
      [ENGINEER]: failed('HTTP 500'),
      [DEVELOPER]: failed(why),
    });
    expect(addresses).toEqual([MAP, ENGINEER, DEVELOPER]);
    expect(last.more).toBe(more);
  });

  it('is left alone, not gone on with, once it refuses three pages in a row', async () => {
    const some = many(12);
    const { last, addresses } = await read({
      [MAP]: pages(...some),
      ...all(some, (i) =>
        i % 3 === 2 && i < 6 ? jobPage(`Software Engineer ${String(i)}`) : failed(),
      ),
    });
    expect(addresses).toHaveLength(10);
    expect(Object.keys(last.jobs)).toHaveLength(2);
    expect(last).not.toHaveProperty('more');
  });

  it.each([
    ['some are left when it’s left alone', 5, 5, true],
    ['the last it has are what it refuses', 4, 4, undefined],
    ['it’s given up on before the last', 4, 2, true],
  ])('has pages it was never asked for where %s', async (_, length, givenUpAt, unasked) => {
    const some = many(length);
    const web = {
      [MAP]: pages(...some),
      ...all(some, (i) => {
        if (i === 0) return jobPage('Software Engineer');
        return failed(i < givenUpAt ? 'HTTP 403' : GIVEN_UP);
      }),
    };
    expect((await read(web)).last.unasked).toBe(unasked);
  });

  it('has none it was never asked for once each was, or is of a kind with no jobs', async () => {
    const posts = many(9, 'blog');
    const web = { ...WEB, [MAP]: pages(...posts, ENGINEER), ...all(posts, () => NO_JOB) };
    expect((await read(web)).last).not.toHaveProperty('unasked');
    // A job that's given up on was asked for once, also where it's not come to again.
    const some = many(5);
    const { last } = await read({
      [MAP]: pages(...some),
      ...all(some, (i) => jobPage(`Software Engineer ${String(i)}`)),
    });
    const refusing = { [MAP]: pages(...some), ...all(some, () => failed('HTTP 403')) };
    const later = await read(refusing, { now: NOW + 30 * DAY, last });
    expect(later.jobs).toEqual([]);
    expect(later.last).not.toHaveProperty('unasked');
  });

  it('passes over a page whose address is too long for a job to go by', async () => {
    const long = `${SITE}/jobs/software-engineer-`.padEnd(2000, '1');
    const { addresses } = await read({ ...WEB, [MAP]: pages(ENGINEER, long, `${long}1`) });
    expect(addresses).toEqual([MAP, ENGINEER, long]);
  });
});
