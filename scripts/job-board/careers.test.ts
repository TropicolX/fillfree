import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { partNamed } from '../../src/job-board/places';
import { OUT_OF_TIME, type Answer } from './ask';
import { LOOK, onCareers, readCareers } from './careers';
import { careersAt, isIn, ON_SITES } from './careers-shares';
import type { Site } from './careers-site';
import { readEntries, writeEntries } from './kept-files';
import { writeTitles } from './known-titles';
import type { Linked } from './linked-site';
import { readLinks } from './page-links';

/* Many careers sites read into a folder. What's read of one is `careers-site.test.ts`'s. */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 0, 11);
const BUSY = 'careers.northwind.example';
const QUIET = 'careers.brightwater.example';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'careers-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const text = (data: string, from?: string): Answer => ({
  kind: 'answered',
  data,
  ...(from !== undefined && { from }),
});
const pages = (...addresses: string[]) =>
  text(`<urlset>${addresses.map((one) => `<url><loc>${one}</loc></url>`).join('')}</urlset>`);
const jobPage = (company = 'Northwind Freight', more: object = {}) =>
  text(
    `<script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      title: 'Software Engineer',
      hiringOrganization: { name: company },
      ...more,
    })}</script>`,
  );
const REFUSED: Answer = { kind: 'failed', why: 'HTTP 403' };
const LATE: Answer = { kind: 'failed', why: OUT_OF_TIME };

/** What there is on the web, by address; there's nothing at any other. */
type Web = Record<string, Answer>;
/** A site with a software job for each page given. */
const hiring = (host: string, ...jobs: Answer[]): Web => {
  const each = (jobs.length === 0 ? [jobPage()] : jobs).map(
    (page, i) => [`https://${host}/jobs/${String(i + 1)}-software-engineer`, page] as const,
  );
  return {
    [`https://${host}/sitemap.xml`]: pages(...each.map(([address]) => address)),
    ...Object.fromEntries(each),
  };
};
const WEB: Web = { ...hiring(BUSY), [`https://${QUIET}/sitemap.xml`]: pages(`https://${QUIET}/`) };

/** Reads the sites, and gives what was asked for, in order, and what's kept. */
type Kept = Site & { whose?: string; goesBy?: string; linked?: Linked };
const readKept = () => readEntries<Kept>(join(folder, 'careers'));

/** Has a folder know of some sites, with how their jobs' pages were once written. */
const know = (hosts: string[], shapes: string[] = []) => {
  const sites = Object.fromEntries(hosts.map((host) => [host, shapes]));
  writeFileSync(join(folder, 'sites.json'), JSON.stringify({ read: [], sites }));
};

async function read(web: Web, hosts: string[], now = NOW, shapes?: string[]) {
  know(hosts, shapes);
  const asked: { address: string; gap: number | undefined }[] = [];
  const said = await readCareers(
    folder,
    async (address, _, { gap } = {}) => {
      asked.push({ address, gap });
      // As a real one does, it takes a while.
      await Promise.resolve();
      return web[address] ?? { kind: 'gone' };
    },
    now,
  );
  const kept = Object.fromEntries(readKept());
  const hostsAsked = [...new Set(asked.map(({ address }) => new URL(address).host))];
  return { said, kept, asked, hosts: hostsAsked };
}
const jobsOn = (site: Site | undefined) => Object.keys(site?.jobs ?? {}).length;

describe('the careers sites of a folder', () => {
  it('are each read by its rules, and kept by the name they’re known by', async () => {
    const rules = text('User-agent: *\nCrawl-delay: 5');
    const web = { ...WEB, [`https://${BUSY}/robots.txt`]: rules };
    const { said, kept, asked } = await read(web, [BUSY, QUIET]);
    expect(asked.filter(({ address }) => address.includes(BUSY))).toEqual([
      { address: `https://${BUSY}/robots.txt`, gap: undefined },
      { address: `https://${BUSY}/`, gap: 5000 },
      { address: `https://${BUSY}/sitemap.xml`, gap: 5000 },
      { address: `https://${BUSY}/jobs/1-software-engineer`, gap: 5000 },
    ]);
    expect(Object.keys(kept).toSorted()).toEqual([QUIET, BUSY]);
    expect(kept[BUSY]?.jobs).toHaveProperty(['jobs/1-software-engineer', 'job', 'foundAt'], NOW);
    expect(said).toBe(
      [
        '1 jobs on 1 careers sites of 2, 2 of the 2 due read',
        '  0 with other companies’ jobs',
        '  0 jobs on 0 by their own links',
      ].join('\n'),
    );
  });

  it('are none that keep programs out, or their jobs from being listed, by their terms', async () => {
    const { hosts } = await read({}, ['amazon.jobs', 'www.amazon.jobs', 'notamazon.jobs']);
    expect(hosts).toEqual(['notamazon.jobs']);
    // An employer's site on a job system that says so is one too.
    const onSystems = ['northwind.breezy.hr', 'northwind.csod.com', 'northwind.fa.oraclecloud.com'];
    expect((await read({}, onSystems)).hosts).toEqual([]);
    // So is a job board that has a site for each town, in each of the countries it's in.
    expect((await read({}, ['kelpwick.hh.kz', 'rabota.by', 'hh.md'])).hosts).toEqual([]);
  });

  it('are none at a site builder’s own address, where templates have made-up jobs', async () => {
    const drafts = ['ai', 'app', 'media', 'website'].map((end) => `northwind.framer.${end}`);
    const { hosts } = await read({}, [...drafts, 'northwind.webflow.io', 'www.framer.com']);
    expect(hosts).toEqual(['www.framer.com']);
  });

  it('are none on a job system whose sites are read by its own lists', async () => {
    const web = { ...WEB, ...hiring('northwind.applytojob.com') };
    // Gem has all of its employers' on one host.
    const { hosts } = await read(web, [BUSY, 'northwind.applytojob.com', 'jobs.gem.com']);
    expect(hosts).toEqual([BUSY]);
    // Nor are the jobs it had here kept.
    writeEntries(join(folder, 'careers'), [['northwind.applytojob.com', readKept().get(BUSY)]]);
    expect((await read(web, ['northwind.applytojob.com'])).kept).toEqual({});
  });

  it('are read at the name they answer at, and not where one has moved to', async () => {
    const web = {
      ...hiring(`www.${BUSY}`),
      [`https://${BUSY}/robots.txt`]: text('', `https://www.${BUSY}/robots.txt`),
      [`https://${QUIET}/robots.txt`]: text('', 'https://www.tidewater.example/search'),
      'https://old.example/robots.txt': text('', 'http://old.example/robots.txt'),
    };
    const { kept, said, hosts } = await read(web, [BUSY, QUIET, 'old.example']);
    expect(kept[BUSY]).toMatchObject({ host: `www.${BUSY}` });
    expect(jobsOn(kept[BUSY])).toBe(1);
    expect(hosts).toEqual([BUSY, QUIET, 'old.example', `www.${BUSY}`]);
    expect(said).toContain(`\n  it leads to another site: 2, such as ${QUIET}, old.example`);
  });

  it('are left for ten hours with jobs, and for six days with none', async () => {
    const at = async (now: number) => (await read(WEB, [QUIET, BUSY], now)).hosts;
    expect(await at(NOW)).toEqual([QUIET, BUSY]);
    expect(await at(NOW + 9 * HOUR)).toEqual([]);
    expect(await at(NOW + 10 * HOUR)).toEqual([BUSY]);
    // Those with jobs come first.
    expect(await at(NOW + 6 * DAY)).toEqual([BUSY, QUIET]);
  });

  it('are left for ten hours with none, where their links weren’t looked at', async () => {
    const first = Date.parse('2026-12-30T03:00:00Z');
    const [last, refused] = ['careers.kelpline.example', 'careers.tidewater.example'];
    const none = { jobs: {}, others: {}, refused: {} };
    writeEntries(join(folder, 'careers'), [
      [last, { ...none, readAt: first - 1, triedAt: first - 1 }],
      [QUIET, { ...none, readAt: first, triedAt: first }],
      // It has no lists that can be read, and may have links that can.
      [refused, { ...none, readAt: 0, triedAt: first - 1 }],
    ]);
    const web = { [`https://${last}/sitemap.xml`]: pages(`https://${last}/`) };
    const at = async (now: number) => (await read(web, [last, QUIET, refused], now)).hosts;
    expect(await at(first + 9 * HOUR)).toEqual([]);
    expect(await at(first + 10 * HOUR)).toEqual([last, refused]);
    // Their links have been looked for since.
    expect(await at(first + 20 * HOUR)).toEqual([]);
  });

  it('are left for ten hours on SAP’s system, where less was read of a job’s page', async () => {
    const first = Date.parse('2026-12-30T04:00:00Z');
    const tried = first + 2 * HOUR;
    const [others, none, since, refused] = ['a', 'b', 'c', 'd'].map((one) => `${one}.example`);
    const last = { triedAt: tried, readAt: first - 1, jobs: {}, others: {}, refused: {} };
    writeEntries(join(folder, 'careers'), [
      [others, { ...last, whose: 'others' }],
      [none, last],
      [since, { ...last, readAt: first, whose: 'others' }],
      [refused, { ...last, readAt: 0 }],
    ] as [string, unknown][]);
    const all = [others, none, since, refused] as string[];
    const at = async (now: number, shape: string) => (await read({}, all, now, [shape])).hosts;
    expect(await at(tried + 9 * HOUR, 'job/*/*')).toEqual([]);
    for (const shape of ['jobs/*/*', 'job/*', 'job/*/*/*', 'job/pilot/*']) {
      expect(await at(tried + 10 * HOUR, shape)).toEqual([]);
    }
    expect(await at(tried + 10 * HOUR, 'job/*/*')).toEqual([others]);
    expect(await at(tried + 20 * HOUR, 'en/job/*/*')).toEqual([others]);
  });

  it('are read from the one it’s longest since it was tried', async () => {
    const other = 'careers.kelpline.example';
    await read(WEB, [QUIET]);
    await read(WEB, [QUIET, other], NOW + DAY);
    expect((await read(WEB, [other, QUIET], NOW + 8 * DAY)).hosts).toEqual([QUIET, other]);
  });

  it('are forgotten once they’re no longer among those to read', async () => {
    await read(WEB, [BUSY]);
    expect((await read(WEB, [])).kept).toEqual({});
  });

  it('are kept where the list of them is missing', async () => {
    await read(WEB, [BUSY]);
    const had = readKept();
    rmSync(join(folder, 'sites.json'));
    const ask = () => Promise.resolve(REFUSED);
    await expect(readCareers(folder, ask, NOW + DAY)).rejects.toThrow('No sites.json there');
    expect(had.size).toBe(1);
    expect(readKept()).toEqual(had);
  });

  it('are read one after another on one domain, and at once on others', async () => {
    const web = { ...hiring('a.kelp.example'), ...hiring('b.kelp.example'), ...WEB };
    const { asked } = await read(web, ['a.kelp.example', 'b.kelp.example', BUSY]);
    const order = asked.map(({ address }) => new URL(address).host);
    expect(order.slice(0, 2)).toEqual(['a.kelp.example', BUSY]);
    expect(order.lastIndexOf('a.kelp.example')).toBeLessThan(order.indexOf('b.kelp.example'));
    // Two employers' whose domains end the same aren't on one.
    const apart = await read(web, ['jobs.kelp.co.uk', 'jobs.pike.co.uk']);
    expect(apart.hosts).toEqual(['jobs.kelp.co.uk', 'jobs.pike.co.uk']);
    expect(new URL(apart.asked[1]?.address ?? '').host).toBe('jobs.pike.co.uk');
  });

  it('are read a few at a time on a job system with hundreds of them', async () => {
    const hosts = Array.from({ length: 12 }, (_, i) => `kelp-${String(i)}.varbi.com`);
    const web = Object.assign({}, ...hosts.map((host) => hiring(host))) as typeof WEB;
    const { asked } = await read(web, hosts);
    const order = asked.map(({ address }) => new URL(address).host);
    // Each turn's first is begun on before any site is done with.
    expect(new Set(order.slice(0, 3)).size).toBe(3);
    expect(order[3]).toBe(order[0]);
    expect(new Set(order).size).toBe(12);
  });

  it('are read one at a time, slowly, where they share a guard', async () => {
    const hosts = ['a', 'b', 'c'].map((one) => `${one}.example`);
    const web = Object.fromEntries(
      hosts.flatMap((host) => {
        const file = `https://${host}/careers/sitemap_index.xml?domain=${host}`;
        const job = `https://${host}/careers/job/1-software-engineer`;
        const slower = host === 'c.example' ? 'User-agent: *\nCrawl-delay: 5\n' : '';
        return [
          [`https://${host}/robots.txt`, text(`${slower}Sitemap: ${file}`)],
          [file, pages(job)],
          [job, jobPage()],
        ];
      }),
    );
    const { asked, said } = await read(web, hosts);
    expect(said).toContain('3 jobs');
    const slow = asked.filter(({ address }) => !address.endsWith('robots.txt'));
    expect(slow.map(({ address }) => new URL(address).host)).toEqual(
      hosts.flatMap((host) => [host, host, host]),
    );
    expect(slow.map(({ gap }) => gap)).toEqual([3, 3, 3, 3, 3, 3, 5, 5, 5].map((s) => s * 1000));
  });
});

describe('a site whose jobs are other companies’', () => {
  /** A page of the same kind for each, told apart by its place. */
  const inPlaces = (...jobs: ((where: object) => Answer)[]) =>
    jobs.map((page, i) =>
      page({ jobLocation: { address: { addressLocality: `Town ${String(i)}` } } }),
    );
  const forClient = (where: object) =>
    jobPage('Tidewater', { description: '<p>Our client is hiring.</p>', ...where });
  const forItself = (where: object) =>
    jobPage('Tidewater', { description: '<p>We build ferries.</p>', ...where });
  const PAST = { validThrough: '2026-12-01' };
  const by =
    (company: string, more: object = {}) =>
    (where: object) =>
      jobPage(company, { ...where, ...more });
  const closed = by('Tidewater', PAST);
  const nine = (company: string, more?: object) =>
    Array.from({ length: 9 }, () => by(company, more));

  it('is told by its front page, before its list is read', async () => {
    const web = {
      ...WEB,
      [`https://${BUSY}/`]: text('<title>Tidewater Recruitment Agency</title>'),
    };
    const { kept, addresses, said } = await read(web, [BUSY]).then((came) => ({
      ...came,
      addresses: came.asked.map(({ address }) => address),
    }));
    expect(addresses).toEqual([`https://${BUSY}/robots.txt`, `https://${BUSY}/`]);
    expect(kept[BUSY]).toMatchObject({ whose: 'others', triedAt: NOW });
    expect(said).toContain('0 jobs on 0 careers sites of 1, 1 of the 1 due read');
    expect(said).toContain('\n  1 with other companies’ jobs');
  });

  it.each([
    ['half are for a client', inPlaces(forClient, forItself)],
    [
      'they’re under four companies’ names',
      inPlaces(by('Tidewater'), by('Kelpline'), by('Pike'), by('Brightwater')),
    ],
    ['ten never say who’s hiring', inPlaces(...nine(''), by(''))],
    ['ten in a row never do, after one that has closed', inPlaces(closed, ...nine(''), by(''))],
  ])('is told by its jobs where %s', async (_, jobs) => {
    const { kept } = await read(hiring(BUSY, ...jobs), [BUSY]);
    expect(kept[BUSY]).toMatchObject({ whose: 'others', jobs: {} });
  });

  it.each([
    ['fewer than half are for a client', inPlaces(forClient, forItself, forItself), 3],
    [
      'they’re under one employer’s names',
      inPlaces(
        ...['Tidewater', 'TIDEWATER', 'tidewater oy', 'TideWater AB', 'Pike'].map((one) => by(one)),
        by('Tidewater'),
      ),
      6,
    ],
    ['the tenth says who’s hiring', inPlaces(...nine(''), by('Tidewater')), 1],
    ['one says who’s hiring, and ten don’t', inPlaces(by('Tidewater'), ...nine(''), by('')), 1],
    ['ten that say so have closed', inPlaces(closed, ...nine('Tidewater', PAST), by('Pike')), 1],
    ['one in each ten says so', inPlaces(...nine(''), closed, by(''), by('Pike')), 1],
  ])('isn’t one where %s', async (_, jobs, many) => {
    const { kept } = await read(hiring(BUSY, ...jobs), [BUSY]);
    expect(kept[BUSY]).toMatchObject({ goesBy: 'Northwind' });
    expect(jobsOn(kept[BUSY])).toBe(many);
  });

  it('isn’t told by a few of its jobs, where there was no time for the rest', async () => {
    const [first, ...rest] = inPlaces(forClient, ...Array.from({ length: 10 }, () => forItself));
    const some = await read(hiring(BUSY, first ?? LATE, LATE), [BUSY]);
    expect(some.kept[BUSY]).toMatchObject({ goesBy: 'Northwind', more: true });
    expect(jobsOn(some.kept[BUSY])).toBe(1);
    const all = await read(hiring(BUSY, first ?? LATE, ...rest), [BUSY], NOW + HOUR);
    expect(jobsOn(all.kept[BUSY])).toBe(11);
    // Its front page has been looked at.
    expect(all.asked.map(({ address }) => address)).not.toContain(`https://${BUSY}/`);
  });

  it('isn’t told by a few of its jobs, where it began to refuse before the rest', async () => {
    const [first, ...rest] = inPlaces(forClient, ...Array.from({ length: 20 }, () => forItself));
    const some = await read(hiring(BUSY, first ?? LATE, ...rest.map(() => REFUSED)), [BUSY]);
    expect(some.kept[BUSY]).toMatchObject({ goesBy: 'Northwind' });
    expect(jobsOn(some.kept[BUSY])).toBe(1);
    const all = await read(hiring(BUSY, first ?? LATE, ...rest), [BUSY], NOW + DAY);
    expect(jobsOn(all.kept[BUSY])).toBe(21);
  });

  it('is told by a few once it has been asked for the rest, though they were refused', async () => {
    const jobs = inPlaces(
      forClient,
      () => REFUSED,
      () => REFUSED,
      () => REFUSED,
    );
    expect((await read(hiring(BUSY, ...jobs), [BUSY])).kept[BUSY]).toMatchObject({
      whose: 'others',
      jobs: {},
    });
  });

  it('is told by ten of its jobs, though there was no time for the rest', async () => {
    const jobs = inPlaces(...Array.from({ length: 10 }, () => forClient));
    const { kept } = await read(hiring(BUSY, ...jobs, LATE), [BUSY]);
    expect(kept[BUSY]).toMatchObject({ whose: 'others', jobs: {} });
    rmSync(join(folder, 'careers'), { recursive: true });
    const nineOnly = await read(hiring(BUSY, ...jobs.slice(1), LATE), [BUSY]);
    expect(nineOnly.kept[BUSY]).toMatchObject({ goesBy: 'Northwind' });
  });

  it('is told by the jobs it has, though it lists more than a run can read', async () => {
    const site = `https://${BUSY}`;
    const lists = Array.from({ length: 17 }, (_, i) => `${site}/${String(i)}.xml`);
    const job = `${site}/jobs/1-software-engineer`;
    const web: Web = {
      ...Object.fromEntries(lists.map((list) => [list, pages(job)])),
      [`${site}/robots.txt`]: text(lists.map((list) => `Sitemap: ${list}`).join('\n')),
      [job]: forClient({}),
    };
    expect((await read(web, [BUSY])).kept[BUSY]).toMatchObject({ whose: 'others', jobs: {} });
  });

  it('is left for 90 days, and then looked at afresh', async () => {
    const agency = { ...WEB, [`https://${BUSY}/`]: text('<title>Tidewater Staffing</title>') };
    await read(agency, [BUSY]);
    expect((await read(WEB, [BUSY], NOW + 89 * DAY)).asked).toEqual([]);
    const { kept } = await read(WEB, [BUSY], NOW + 90 * DAY);
    expect(kept[BUSY]).toMatchObject({ goesBy: 'Northwind' });
    expect(jobsOn(kept[BUSY])).toBe(1);
  });

  it('is looked at by its front page once, where that can be read', async () => {
    const front = `https://${BUSY}/`;
    const wasAsked = async (web: Web, day: number) =>
      (await read(web, [BUSY], NOW + day * DAY)).asked.some(({ address }) => address === front);
    expect(await wasAsked({ ...WEB, [front]: REFUSED }, 0)).toBe(true);
    expect(await wasAsked(WEB, 1)).toBe(true);
    expect(await wasAsked(WEB, 2)).toBe(false);
    // Nor where there's none.
    rmSync(join(folder, 'careers'), { recursive: true });
    expect(await wasAsked(hiring(BUSY), 0)).toBe(true);
    expect(await wasAsked(hiring(BUSY), 1)).toBe(false);
    const closed = text('User-agent: *\nDisallow: /$');
    rmSync(join(folder, 'careers'), { recursive: true });
    expect(await wasAsked({ ...WEB, [`https://${BUSY}/robots.txt`]: closed }, 3)).toBe(false);
  });

  describe('once a front page tells more than it did', () => {
    const front = `https://${BUSY}/`;
    /** Reads a site whose front page was looked at before that, and is this now. */
    const readAgain = async (now: Answer, look?: number) => {
      const site = { readAt: 1, triedAt: 1, others: {}, refused: {}, jobs: {} };
      const last = { ...site, goesBy: 'Tidewater', ...(look !== undefined && { look }) };
      writeEntries(join(folder, 'careers'), [[BUSY, last]]);
      const { asked, kept } = await read({ ...WEB, [front]: now }, [BUSY]);
      return { times: asked.filter(({ address }) => address === front).length, its: kept[BUSY] };
    };

    it.each([undefined, LOOK - 1])('is looked at once more, if it last was in %s', async (look) => {
      const { times, its } = await readAgain(text('<title>Northwind</title>'), look);
      expect(times).toBe(1);
      expect(its).toMatchObject({ goesBy: 'Northwind', look: LOOK });
      expect(jobsOn(its)).toBe(1);
      const next = await read(WEB, [BUSY], NOW + DAY);
      expect(next.asked.map(({ address }) => address)).not.toContain(front);
      expect(next.kept[BUSY]).toMatchObject({ goesBy: 'Northwind', look: LOOK });
    });

    it('is left out where it says so now, and isn’t looked at where it was since', async () => {
      const agencys = text('<title>Tidewater Staffing</title>');
      expect(await readAgain(agencys)).toMatchObject({ times: 1, its: { whose: 'others' } });
      const since = await readAgain(agencys, LOOK);
      expect(since).toMatchObject({ times: 0, its: { goesBy: 'Tidewater', look: LOOK } });
      expect(jobsOn(since.its)).toBe(1);
    });

    it('keeps the name it had where it says nothing now, or can’t be read', async () => {
      const gone = await readAgain({ kind: 'gone' });
      expect(gone.its).toMatchObject({ goesBy: 'Tidewater', look: LOOK });
      const refused = await readAgain(REFUSED);
      expect(refused.its).toMatchObject({ goesBy: 'Tidewater' });
      expect(refused.its).not.toHaveProperty('look');
      expect(jobsOn(refused.its)).toBe(1);
    });
  });
});

describe('a careers site read by its own links', () => {
  const SITE = `https://${QUIET}`;
  const [LIST, PILOT] = [`${SITE}/careers`, `${SITE}/careers/night-pilot`];
  const link = (to: string) => `<a href="${to}">Night Pilot</a>`;
  const words = `<h1>Night Pilot</h1><p>${'You sail our boats. '.repeat(25)}Send us your CV.</p>`;
  /** One whose list for search engines has no job, but whose front page leads to one. */
  const LINKED: Web = {
    [`${SITE}/sitemap.xml`]: pages(`${SITE}/`),
    [`${SITE}/`]: text(`<title>Brightwater</title><a href="/careers">Careers</a>`),
    [LIST]: text(link('/careers/night-pilot')),
    [PILOT]: text(words),
  };
  const asks = async (web: Web, now = NOW) =>
    (await read(web, [QUIET], now)).asked.map(({ address }) => address.replace(SITE, ''));
  const linkedJobs = () => Object.keys(readKept().get(QUIET)?.linked?.jobs ?? {});
  const NAME = 'careers/night-pilot';
  beforeEach(() => {
    writeTitles(folder, { titles: new Set(['night pilot']), roles: new Set() });
  });

  it('is one whose lists have no job, with its front page asked for once', async () => {
    const { said, kept, asked } = await read(LINKED, [QUIET]);
    const at = ['/robots.txt', '/', '/sitemap.xml', '/careers', '/careers/night-pilot'];
    expect(asked.map(({ address }) => address.replace(SITE, ''))).toEqual(at);
    expect(kept[QUIET]).toMatchObject({
      goesBy: 'Brightwater',
      jobs: {},
      linked: { company: 'Brightwater', jobs: { [NAME]: { job: { title: 'Night Pilot' } } } },
    });
    expect(kept[QUIET]).not.toHaveProperty('more');
    expect(said.split('\n').slice(0, 3)).toEqual([
      '1 jobs on 1 careers sites of 1, 1 of the 1 due read',
      '  0 with other companies’ jobs',
      '  1 jobs on 1 by their own links',
    ]);
    // It has a job, so it's read again as soon as any that has.
    expect(await asks(LINKED, NOW + 10 * HOUR)).toEqual([
      '/robots.txt',
      '/sitemap.xml',
      '/careers',
    ]);
    expect(linkedJobs()).toEqual([NAME]);
  });

  it('is none before there’s anything to tell what a title is like', async () => {
    rmSync(join(folder, 'titles.json'));
    expect(await asks(LINKED)).toEqual(['/robots.txt', '/', '/sitemap.xml']);
    expect(readKept().get(QUIET)).not.toHaveProperty('linked');
  });

  it('is none whose lists have a job, nor once they do', async () => {
    const listed = { ...LINKED, [`${SITE}/sitemap.xml`]: pages(PILOT), [PILOT]: jobPage() };
    await read(LINKED, [QUIET]);
    expect(await asks(listed, NOW + DAY)).not.toContain('/careers');
    expect(jobsOn(readKept().get(QUIET))).toBe(1);
    expect(readKept().get(QUIET)).not.toHaveProperty('linked');
    // They can't be read now, but may still have it.
    const refusing = { ...LINKED, [`${SITE}/sitemap.xml`]: REFUSED };
    expect(await asks(refusing, NOW + 2 * DAY)).toEqual(['/robots.txt', '/sitemap.xml']);
    expect(jobsOn(readKept().get(QUIET))).toBe(1);
  });

  it('is none whose jobs say nothing of who’s hiring, nor where there’s no time', async () => {
    const at = Array.from({ length: 10 }, (_, i) => `${SITE}/jobs/${String(i)}-night-pilot`);
    const unnamed = Object.fromEntries(at.map((one) => [one, jobPage('')]));
    const unsaid = { ...LINKED, ...unnamed, [`${SITE}/sitemap.xml`]: pages(...at) };
    expect(await asks(unsaid)).not.toContain('/careers');
    expect(readKept().get(QUIET)).toMatchObject({ whose: 'others' });
    rmSync(join(folder, 'careers'), { recursive: true });
    const late = { ...LINKED, [`${SITE}/sitemap.xml`]: LATE };
    expect(await asks(late)).toEqual(['/robots.txt', '/', '/sitemap.xml']);
  });

  it('can be one with no list, or whose lists refuse, and those are read later', async () => {
    const other = `${SITE}/other.xml`;
    const robots = text(`Sitemap: ${SITE}/sitemap.xml\nSitemap: ${other}`);
    const web = { ...LINKED, [`${SITE}/robots.txt`]: robots, [other]: LATE };
    for (const last of [REFUSED, { kind: 'gone' } as const]) {
      const { kept, said } = await read({ ...web, [`${SITE}/sitemap.xml`]: last }, [QUIET]);
      expect(kept[QUIET]).toMatchObject({
        ...{ host: QUIET, readAt: NOW, triedAt: NOW, goesBy: 'Brightwater' },
        ...{ jobs: {}, lists: [other], linked: { jobs: { [NAME]: { readAt: NOW } } } },
      });
      expect(said).toContain('1 of the 1 due read');
      rmSync(join(folder, 'careers'), { recursive: true });
    }
  });

  it('remembers its other pages, and has no lists left where there are none', async () => {
    const [others, refused] = [{ 'jobs/1': { seenAt: 1, was: 'no job' } }, { 'jobs/2': 2 }];
    writeEntries(join(folder, 'careers'), [
      [QUIET, { readAt: 0, triedAt: 0, jobs: {}, others, refused }],
    ]);
    await read({ ...LINKED, [`${SITE}/sitemap.xml`]: { kind: 'gone' } }, [QUIET]);
    expect(readKept().get(QUIET)).toMatchObject({ readAt: NOW, others, refused });
    expect(readKept().get(QUIET)).not.toHaveProperty('lists');
    expect(linkedJobs()).toEqual([NAME]);
  });

  it('keeps what it had where they can’t be read, as old as it was', async () => {
    await read(LINKED, [QUIET]);
    const refusing = { ...LINKED, [LIST]: REFUSED, [`${SITE}/`]: REFUSED };
    const { kept } = await read(refusing, [QUIET], NOW + DAY);
    expect(kept[QUIET]).toMatchObject({ readAt: NOW, triedAt: NOW + DAY });
    expect(linkedJobs()).toEqual([NAME]);
    // Nor are its lists there now.
    const without = { ...refusing, [`${SITE}/sitemap.xml`]: { kind: 'gone' } as const };
    const { said } = await read(without, [QUIET], NOW + 2 * DAY);
    expect(said).toContain(`\n  no list of its pages: 1, such as ${QUIET}`);
    expect(readKept().get(QUIET)).toMatchObject({ readAt: NOW, triedAt: NOW + 2 * DAY });
    expect(linkedJobs()).toEqual([NAME]);
  });

  it('is read by its lists alone where its front page refuses', async () => {
    const { kept } = await read({ ...LINKED, [`${SITE}/`]: REFUSED }, [QUIET]);
    expect(kept[QUIET]).toMatchObject({ readAt: NOW, triedAt: NOW });
    expect(kept[QUIET]).not.toHaveProperty('linked');
  });

  it('is as due as it was where there was no time for them', async () => {
    await read(LINKED, [QUIET]);
    const late = { ...LINKED, [LIST]: LATE, [`${SITE}/`]: LATE };
    await read(late, [QUIET], NOW + DAY);
    expect(readKept().get(QUIET)).toMatchObject({ readAt: NOW, triedAt: NOW });
    expect(linkedJobs()).toEqual([NAME]);
  });

  it('is gone on with at once where there were more than there was time for', async () => {
    const refusing = { ...LINKED, [PILOT]: LATE, [`${SITE}/sitemap.xml`]: REFUSED };
    expect((await read(refusing, [QUIET])).kept[QUIET]).toMatchObject({ readAt: NOW, more: true });
    rmSync(join(folder, 'careers'), { recursive: true });
    const { kept } = await read({ ...LINKED, [PILOT]: LATE }, [QUIET]);
    expect(kept[QUIET]).toMatchObject({ more: true, linked: { more: true } });
    expect(await asks(LINKED, NOW + HOUR)).toContain('/careers/night-pilot');
    expect(readKept().get(QUIET)).not.toHaveProperty('more');
  });

  it('can have other companies’ jobs, by what they say', async () => {
    const names = ['Kelpline', 'Tidewater', 'Harbour Ferries', 'Pike and Harrow', 'Inkwell Maps'];
    const jobs = names.map((name, i) => [`${PILOT}-${String(i)}`, jobPage(name)] as const);
    const list = text(jobs.map(([address]) => link(address)).join(''));
    const { kept } = await read({ ...LINKED, ...Object.fromEntries(jobs), [LIST]: list }, [QUIET]);
    expect(kept[QUIET]).toMatchObject({ whose: 'others', jobs: {} });
    expect(kept[QUIET]).not.toHaveProperty('linked');
  });

  it('isn’t told to have others’ by a few, where there was no time for the rest', async () => {
    const names = ['Kelpline', 'Tidewater', 'Harbour Ferries', 'Pike and Harrow'];
    const jobs = names.map((name, i) => [`${PILOT}-${String(i)}`, jobPage(name)] as const);
    const list = text([...jobs.map(([address]) => address), PILOT].map(link).join(''));
    const web = { ...LINKED, ...Object.fromEntries(jobs), [LIST]: list, [PILOT]: LATE };
    const { kept } = await read(web, [QUIET]);
    expect(kept[QUIET]).toMatchObject({ goesBy: 'Brightwater', more: true });
    expect(linkedJobs()).toHaveLength(4);
    // Nor where its list, or its front page with it, can't be read the next times.
    const without = { ...web, [LIST]: LATE };
    const refusing = { ...web, [LIST]: REFUSED };
    const others = [without, refusing, { ...refusing, [`${SITE}/`]: REFUSED }];
    for (const [i, then] of others.entries()) {
      const triedAt = NOW + (i + 1) * DAY;
      const again = await read(then, [QUIET], triedAt);
      expect(again.kept[QUIET]).toMatchObject({ goesBy: 'Brightwater', triedAt });
      expect(linkedJobs()).toHaveLength(4);
    }
    // Nor where it began to refuse before the rest, but where it was asked for all of them.
    for (const [many, whose] of [
      [4, undefined],
      [3, 'others'],
    ] as const) {
      rmSync(join(folder, 'careers'), { recursive: true });
      const refused = Array.from({ length: many }, (_, i) => `${PILOT}-x${String(i)}`);
      const links = [...jobs.map(([address]) => address), ...refused].map(link).join('');
      const refusing = Object.fromEntries(refused.map((address) => [address, REFUSED]));
      const some = await read({ ...web, ...refusing, [LIST]: text(links) }, [QUIET]);
      expect(some.kept[QUIET]?.whose).toBe(whose);
      expect(some.kept[QUIET]).not.toHaveProperty('more');
    }
  });

  it('isn’t gone on with at once where there was no time to find a list', async () => {
    const { kept } = await read({ ...LINKED, [LIST]: LATE }, [QUIET]);
    expect(kept[QUIET]).toMatchObject({ readAt: NOW, linked: { more: true, on: {} } });
    expect(kept[QUIET]).not.toHaveProperty('more');
    expect(await asks(LINKED, NOW + 9 * HOUR)).toEqual([]);
    // But as soon as any that isn't all read.
    expect(await asks(LINKED, NOW + 10 * HOUR)).toContain('/careers/night-pilot');
    rmSync(join(folder, 'careers'), { recursive: true });
    // Where its lists for search engines can't be read either, that's what is said of it.
    const without = { ...LINKED, [LIST]: LATE, [`${SITE}/sitemap.xml`]: REFUSED };
    const { said } = await read(without, [QUIET]);
    expect(said).toContain(`\n  HTTP 403: 1, such as ${QUIET}`);
    expect(readKept().get(QUIET)).toMatchObject({ readAt: 0, triedAt: NOW });
  });

  it('has them there as any, and told apart where only words tell of them', async () => {
    await read({ ...LINKED, ...hiring(BUSY) }, [QUIET, BUSY]);
    const there = onCareers(folder, NOW);
    expect(there.employers.map(({ employer, jobs }) => [employer.name, jobs.length])).toEqual(
      expect.arrayContaining([
        [QUIET, 1],
        [BUSY, 1],
      ]),
    );
    expect([...there.inWords]).toEqual([QUIET]);
    // It's known there by the host its pages are on.
    const www = `www.${QUIET}`;
    const moved = Object.entries(LINKED).map(
      ([at, came]) => [at.replace(QUIET, www), came] as const,
    );
    const robots = { [`${SITE}/robots.txt`]: text('', `https://${www}/robots.txt`) };
    rmSync(join(folder, 'careers'), { recursive: true });
    await read({ ...Object.fromEntries<Answer>(moved), ...robots }, [QUIET]);
    expect([...onCareers(folder, NOW).inWords]).toEqual([www]);
    rmSync(join(folder, 'careers'), { recursive: true });
    await read({ ...LINKED, [PILOT]: jobPage() }, [QUIET]);
    expect(onCareers(folder, NOW).employers).toHaveLength(1);
    expect([...onCareers(folder, NOW).inWords]).toEqual([]);
  });
});

describe('a careers site that can’t be read', () => {
  it('keeps what it had, and is tried again as often as any', async () => {
    await read(WEB, [BUSY]);
    const web = { ...WEB, [`https://${BUSY}/robots.txt`]: REFUSED };
    const { kept, said, asked } = await read(web, [BUSY], NOW + DAY);
    expect(asked).toHaveLength(1);
    expect(kept[BUSY]).toMatchObject({ readAt: NOW, triedAt: NOW + DAY });
    expect(jobsOn(kept[BUSY])).toBe(1);
    expect(said).toBe(
      [
        '1 jobs on 1 careers sites of 1, 0 of the 1 due read',
        '  0 with other companies’ jobs',
        '  0 jobs on 0 by their own links',
        `  HTTP 403: 1, such as ${BUSY}`,
      ].join('\n'),
    );
    expect((await read(WEB, [BUSY], NOW + DAY + HOUR)).asked).toEqual([]);
  });

  it.each(['robots.txt', '', 'sitemap.xml'])(
    'is as due as it was where the run had no time for its /%s',
    async (file) => {
      await read({ [`https://${QUIET}/${file}`]: LATE }, [QUIET]);
      expect((await read(WEB, [QUIET], NOW + HOUR)).hosts).toEqual([QUIET]);
    },
  );

  it('is gone on with at once where it had more pages than there was time for', async () => {
    const { kept } = await read({ ...WEB, [`https://${BUSY}/jobs/1-software-engineer`]: LATE }, [
      BUSY,
    ]);
    expect(kept[BUSY]).toMatchObject({ more: true });
    expect((await read(WEB, [BUSY], NOW + HOUR)).hosts).toEqual([BUSY]);
  });

  it('waits its ten hours where it had more, but couldn’t be read since', async () => {
    const first = { ...WEB, [`https://${BUSY}/jobs/1-software-engineer`]: LATE };
    expect(jobsOn((await read(first, [BUSY])).kept[BUSY])).toBe(0);
    const refused = { [`https://${BUSY}/robots.txt`]: REFUSED };
    const { kept, hosts } = await read(refused, [BUSY], NOW + HOUR);
    expect(hosts).toEqual([BUSY]);
    expect(kept[BUSY]).toMatchObject({ more: true });
    expect((await read(WEB, [BUSY], NOW + 10 * HOUR)).hosts).toEqual([]);
    expect(jobsOn((await read(WEB, [BUSY], NOW + 11 * HOUR)).kept[BUSY])).toBe(1);
  });

  it('has the lists there was no time for read next, in ten hours, where those before fail', async () => {
    const at = (name: string) => `https://${BUSY}/${name}`;
    const lists = Array.from({ length: 17 }, (_, i) => at(`${String(i)}.xml`));
    const job = at('jobs/1-software-engineer');
    const web: Web = {
      ...Object.fromEntries(lists.map((list) => [list, REFUSED])),
      [at('robots.txt')]: text(lists.map((list) => `Sitemap: ${list}`).join('\n')),
      [job]: jobPage(),
    };
    const first = await read(web, [BUSY]);
    const [left = ''] = first.kept[BUSY]?.lists ?? [];
    expect(first.kept[BUSY]?.lists).toHaveLength(1);
    expect(first.asked.map(({ address }) => address)).not.toContain(left);
    // Kept too where the run after has no time for any, or can't read its rules.
    const noTime = { ...web, ...Object.fromEntries(lists.map((list) => [list, LATE])) };
    expect((await read(noTime, [BUSY], NOW + 9 * HOUR)).asked).toEqual([]);
    expect((await read(noTime, [BUSY], NOW + 10 * HOUR)).kept[BUSY]?.lists).toEqual([left]);
    const closed = { ...web, [at('robots.txt')]: REFUSED };
    expect((await read(closed, [BUSY], NOW + 11 * HOUR)).kept[BUSY]?.lists).toEqual([left]);

    const second = await read({ ...web, [left]: pages(job) }, [BUSY], NOW + 21 * HOUR);
    expect(second.asked[2]?.address).toBe(left);
    expect(jobsOn(second.kept[BUSY])).toBe(1);
  });

  it('has none to read next where every list was read and failed', async () => {
    const lists = [`https://${BUSY}/1.xml`, `https://${BUSY}/2.xml`];
    writeEntries(join(folder, 'careers'), [
      [BUSY, { readAt: 0, triedAt: 0, jobs: {}, others: {}, refused: {}, lists }],
    ]);
    const { kept } = await read(Object.fromEntries(lists.map((list) => [list, REFUSED])), [BUSY]);
    expect(kept[BUSY]).toMatchObject({ triedAt: NOW });
    expect(kept[BUSY]).not.toHaveProperty('lists');
  });

  it('is told with why, the commonest first, with some of each', async () => {
    const web = { [`https://${QUIET}/robots.txt`]: REFUSED };
    const { said } = await read(web, [QUIET, 'a.example', 'b.example', 'c.example', 'd.example']);
    expect(said.split('\n').slice(3)).toEqual([
      '  no list of its pages: 4, such as a.example, b.example, c.example',
      `  HTTP 403: 1, such as ${QUIET}`,
    ]);
  });
});

describe('a run over careers sites', () => {
  it('writes what it has as it goes, in case it’s cut short', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    know(Array.from({ length: 300 }, (_, i) => `${String(i)}.example`));
    const seen: boolean[] = [];
    await readCareers(folder, (address) => {
      const at = ['https://200.example/sitemap.xml', 'https://299.example/sitemap.xml'];
      if (at.includes(address)) {
        seen.push(existsSync(join(folder, 'careers')));
        vi.setSystemTime(NOW + 10 * MINUTE);
      }
      return Promise.resolve({ kind: 'gone' });
    });
    expect(seen).toEqual([false, true]);
  });

  it('asks for the pages written as a site’s jobs were when it was found', async () => {
    const site = 'northwind.example';
    const job = `https://${site}/crew/1-night-pilot`;
    const web = { [`https://${site}/sitemap.xml`]: pages(job), [job]: jobPage() };
    expect(jobsOn((await read(web, [site])).kept[site])).toBe(0);
    const { kept } = await read(web, [site], NOW + 8 * DAY, ['crew/*']);
    expect(jobsOn(kept[site])).toBe(1);
  });

  it('reads one share of them where it’s given one, and leaves the rest as they are', async () => {
    const hosts = Array.from({ length: 12 }, (_, i) => `careers.harbour-${String(i)}.example`);
    know(hosts);
    writeEntries(careersAt(folder), [[hosts[0] ?? '', { jobs: {} }]]);
    const asked = new Set<string>();
    const share = { at: 2, of: 3 };
    const ask = (address: string): Promise<Answer> => {
      asked.add(new URL(address).host);
      return Promise.resolve({ kind: 'gone' });
    };
    const said = await readCareers(folder, ask, NOW, share);
    const theirs = hosts.filter((host) => isIn(share, host));
    expect(theirs.length).toBeGreaterThan(1);
    expect([...asked]).toEqual(theirs);
    expect([...readEntries(careersAt(folder, share)).keys()].toSorted()).toEqual(theirs.toSorted());
    expect([...readKept().keys()]).toEqual(hosts.slice(0, 1));
    expect(said).toContain(` careers sites of ${String(theirs.length)},`);
    // Whom they link to is for `careers-shares.ts` to put with the others' too.
    expect(existsSync(join(careersAt(folder, share), 'links'))).toBe(true);
    expect(existsSync(join(careersAt(folder), 'links'))).toBe(false);
  });

  it('notes whose board or job system the sites lead to, as some have their jobs there', async () => {
    const link = (to: string) => `<a href="${to}">Jobs</a>`;
    const web = {
      ...WEB,
      // One on its front page, and one on a job's.
      [`https://${QUIET}/`]: text(link('https://jobs.lever.co/brightwater')),
      ...hiring(
        BUSY,
        jobPage('Northwind Freight', { url: 'https://northwind.bamboohr.com/careers/7' }),
      ),
      // What it lets a program read isn't a page.
      [`https://${BUSY}/robots.txt`]: text('# As at https://jobs.lever.co/harbour'),
      // On Eightfold's system, whose sites are read one after another.
      [`https://${QUIET}/robots.txt`]: text(
        `Sitemap: https://${QUIET}/careers/sitemap.xml?domain=brightwater.example`,
      ),
      // One that has moved to its board has no page of its own.
      'https://jobs.kelpline.example/robots.txt': text('', 'https://klp.bamboohr.com/robots.txt'),
    };
    const seen = () => readLinks(join(folder, 'careers'), ON_SITES);
    await read(web, [BUSY, QUIET, 'jobs.kelpline.example']);
    expect(seen().employers).toEqual([{ board: 'lever', name: 'brightwater' }]);
    expect(seen().sites.toSorted()).toEqual(['klp.bamboohr.com', 'northwind.bamboohr.com']);

    // Those there were stay, as a site's front page is only looked at once.
    const front = text(link('https://jobs.lever.co/tidewater'));
    await read({ 'https://tidewater.example/': front }, ['tidewater.example']);
    expect(seen().employers.map(({ name }) => name)).toEqual(['brightwater', 'tidewater']);
    expect(seen().sites).toHaveLength(2);
  });

  it('goes on where something goes wrong with a site, and says what', async () => {
    know(['a.example', 'b.example']);
    const said = await readCareers(folder, (address) => {
      if (address.startsWith('https://a.')) throw new RangeError('too deep');
      return Promise.resolve({ kind: 'gone' });
    });
    expect(said).toContain('\n  RangeError: too deep: 1, such as a.example');
    expect(said).toContain('\n  no list of its pages: 1, such as b.example');
  });
});

describe('the jobs on careers sites', () => {
  const [OTHER, LAST] = [{ title: 'Backend Developer' }, { title: 'Data Engineer' }];
  /** Who has jobs there a while after they're read, where, and which. */
  const after = (days: number) =>
    onCareers(folder, NOW + days * DAY).employers.map(
      ({ employer: { board, name, company }, jobs }) => [
        ...[board, name, company],
        ...jobs.map(({ job }) => job),
      ],
    );
  /** The companies with one on a site that isn't all read. */
  const unread = (days = 0) => onCareers(folder, NOW + days * DAY).unread;
  const [FIRST, SECOND] = ['jobs/1-software-engineer', 'jobs/2-software-engineer'];

  it('are by who’s hiring, at the host their pages are on', async () => {
    const theirs = `www.${BUSY}`;
    const web = {
      ...hiring(theirs, jobPage(), jobPage('Northwind Air', OTHER), jobPage(undefined, LAST)),
      [`https://${BUSY}/robots.txt`]: text('', `https://${theirs}/robots.txt`),
    };
    await read(web, [BUSY, QUIET]);
    expect(after(0)).toEqual([
      ['careers', theirs, 'Northwind Freight', FIRST, 'jobs/3-software-engineer'],
      ['careers', theirs, 'Northwind Air', SECOND],
    ]);
  });

  it('are there until they close, or their site hasn’t been read for three days', async () => {
    const closing = jobPage(undefined, { ...OTHER, validThrough: '2027-01-11' });
    await read(hiring(BUSY, jobPage(), closing), [BUSY]);
    expect(after(1)).toEqual([['careers', BUSY, 'Northwind Freight', FIRST, SECOND]]);
    expect(after(3)).toEqual([['careers', BUSY, 'Northwind Freight', FIRST]]);
    // Asked for again since, but not read.
    await read({ [`https://${BUSY}/robots.txt`]: REFUSED }, [BUSY], NOW + 3 * DAY);
    expect(after(3)).toHaveLength(1);
    expect(unread(3)).toEqual([]);
    expect(after(3.1)).toEqual([]);
    // It may have both still.
    expect(unread(3.1)).toEqual(['Northwind Freight', 'Northwind Freight']);
  });

  it('may not be all of a company’s where some of its site isn’t read', () => {
    const job = { company: 'Kelpline', readAt: NOW, job: { job: 'jobs/1', title: 'Talent Pool' } };
    const site = { readAt: NOW, triedAt: NOW, jobs: { 'jobs/1': job }, others: {}, refused: {} };
    const isUnread = (over: object) => {
      writeEntries(join(folder, 'careers'), [[BUSY, { ...site, ...over }]]);
      return unread().length > 0;
    };
    expect(isUnread({})).toBe(false);
    expect(isUnread({ more: true })).toBe(true);
    expect(isUnread({ unasked: true })).toBe(true);
    expect(isUnread({ lists: ['https://careers.example/jobs.xml'] })).toBe(true);
    expect(isUnread({ refused: { 'jobs/2': NOW } })).toBe(true);
    expect(unread()).toEqual(['Kelpline']);
  });

  it('are each there once where an employer has them on two sites', async () => {
    const inTown = (town: string, title = 'Software Engineer') =>
      jobPage('Northwind Freight AB', { title, jobLocation: { address: town } });
    const other = 'careers.kelpline.example';
    const web = {
      ...hiring(BUSY, jobPage(undefined, { jobLocation: { address: 'Ystad' } })),
      ...hiring(other, jobPage('Kelpline', { jobLocation: { address: 'Ystad' } })),
      // Two of its own that would be the same by their names stay two.
      ...hiring(QUIET, inTown('Ystad'), inTown('Haarlem'), inTown('Haarlem', 'Software engineer')),
    };
    await read(web, [BUSY, QUIET, other]);
    expect(after(0)).toEqual([
      ['careers', other, 'Kelpline', FIRST],
      ['careers', QUIET, 'Northwind Freight AB', FIRST, SECOND, 'jobs/3-software-engineer'],
    ]);
  });

  it('are two where they’re open to as many countries, but not the same ones', async () => {
    const remoteIn = (part: string) =>
      jobPage(undefined, {
        jobLocationType: 'TELECOMMUTE',
        applicantLocationRequirements: [...(partNamed(part) ?? [])]
          .slice(0, 21)
          .map((name) => ({ name })),
      });
    const web = { ...hiring(BUSY, remoteIn('latam')), ...hiring(QUIET, remoteIn('eu')) };
    await read(web, [BUSY, QUIET]);
    expect(after(0)).toHaveLength(2);
  });

  describe('that have a code for a company, or a name that’s nobody’s', () => {
    const SITE = 'careers.kelpline.example';
    /** The companies that a site's jobs are given out under. */
    const under = (
      companies: string[],
      page = 'job/Ystad-Cook',
      { end = '/', ...over }: { end?: string; [more: string]: unknown } = {},
    ) => {
      const jobs = companies.map((company, i) => {
        const [job, where] = [`${page}/${String(i + 1)}${end}`, { places: [], countries: ['SE'] }];
        return [job, { company, readAt: NOW, job: { job, title: `Cook ${job}`, ...where } }];
      });
      const site = { readAt: NOW, triedAt: NOW, others: {}, refused: {}, goesBy: 'Kelpline Ports' };
      writeEntries(join(folder, 'careers'), [
        [SITE, { ...site, jobs: Object.fromEntries(jobs) as unknown, ...over }],
      ]);
      return after(0).map(([, , company]) => company);
    };

    it('are under the name on its front page', async () => {
      const page = `https://${SITE}/job/Ystad-Cook/2027/`;
      const web = {
        [`https://${SITE}/`]: text('<title>Careers at Kelpline Ports</title>'),
        [`https://${SITE}/sitemap.xml`]: pages(page),
        [page]: jobPage('kelplinepo', { title: 'Cook' }),
      };
      const { kept } = await read(web, [SITE]);
      expect(kept[SITE]).toMatchObject({ goesBy: 'Kelpline Ports' });
      expect(after(0)).toEqual([['careers', SITE, 'Kelpline Ports', 'job/Ystad-Cook/2027/']]);
      // It's looked at no more, and still known.
      await read(web, [SITE], NOW + DAY);
      expect(after(1)).toHaveLength(1);
      expect(after(1)[0]).toContain('Kelpline Ports');
    });

    it.each(['kelplinepo', 'kelplineP2', 'klp2027', 'klp', '0002027'])(
      'are where it’s %s',
      (code) => {
        expect(under([code])).toEqual(['Kelpline Ports']);
        expect(under([code], 'job/Ystad-Cook', { more: true })).toEqual(['Kelpline Ports']);
        expect(unread()).toEqual(['Kelpline Ports']);
      },
    );

    it.each(['Kelpline', 'KLP', 'kelpline ports', 'KelplineP2', 'kelp-line', 'kelplineP'])(
      'are left under a name, such as %s',
      (name) => {
        expect(under([name])).toEqual([name]);
      },
    );

    it('are told from a name in small letters by how their pages are written', () => {
      expect(under(['kelpline'], 'jobs/ystad-cook')).toEqual(['kelpline']);
      expect(under(['kelpline'], 'job/cook/2027/ystad')).toEqual(['kelpline']);
      expect(under(['kelpline'], 'en/job/Ystad-Cook')).toEqual(['Kelpline Ports']);
      for (const end of ['', '-en_GB', '-en_GB/']) {
        expect(under(['kelpline'], 'job/Ystad-Cook', { end })).toEqual(['Kelpline Ports']);
      }
      expect(under(['kelpline'], 'job/Ystad-Cook', { end: '-cook' })).toEqual(['kelpline']);
    });

    it('are under the site’s name where theirs is nobody’s', () => {
      const jobs = 'jobs/ystad-cook';
      expect(under(['Test', 'Tidewater', 'our team'], jobs)).toEqual([
        'Kelpline Ports',
        'Tidewater',
      ]);
      // Where that’s nobody's either, it goes by its address.
      expect(under(['Test'], jobs, { goesBy: 'Vacancies' })).toEqual(['Kelpline']);
      expect(under(['Test'], jobs, { goesBy: undefined })).toEqual(['Kelpline']);
      const on = { host: 'tidewater.catsone.nl', goesBy: 'Catsone' };
      expect(under(['CATS', 'Kelpline'], jobs, on)).toEqual(['Tidewater', 'Kelpline']);
    });

    it('are one company’s, whichever of its codes they’re under', () => {
      expect(under(['kelplinepo', 'Tidewater', 'kelplineP2'])).toEqual([
        'Kelpline Ports',
        'Tidewater',
      ]);
    });

    it('go by the site’s name where its front page hasn’t been read', () => {
      expect(under(['klpP2'], 'job/Ystad-Cook', { goesBy: undefined })).toEqual(['Kelpline']);
      const host = 'careers.tidewater.example';
      expect(under(['klpP2'], 'job/Ystad-Cook', { goesBy: undefined, host })).toEqual([
        'Tidewater',
      ]);
    });

    it('are so too where they were found by its links', () => {
      const job = { job: 'job/Ystad-Cook/7/', title: 'Cook', places: [], countries: ['SE'] };
      const jobs = { [job.job]: { company: 'kelplinepo', readAt: NOW, job } };
      expect(under([], '', { linked: { company: 'Kelpline', jobs, on: {}, others: {} } })).toEqual([
        'Kelpline Ports',
      ]);
    });
  });

  it('are none on a site that’s left out since it was read', async () => {
    await read(hiring(BUSY), [BUSY]);
    expect(after(0)).toHaveLength(1);
    const kept = readKept().get(BUSY);
    // A system's, too, at any of its hosts
    for (const host of ['northwind.breezy.hr', 'applitrack.com', 'a1.applitrack.com']) {
      writeEntries(careersAt(folder), [[host, kept]]);
      expect(after(0)).toEqual([]);
    }
  });

  it('are left out where the extension couldn’t keep one by its site’s name', async () => {
    const long = `${'long.'.repeat(20)}example`;
    await read({ ...hiring(long), ...hiring(BUSY) }, [long, BUSY]);
    expect(after(0)).toEqual([['careers', BUSY, 'Northwind Freight', FIRST]]);
  });
});
