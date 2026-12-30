import { describe, expect, it } from 'vitest';
import { looksLikeJob, looksLikeList, MAY_BE_JOB, sitesWithJobs } from './crawl-pages';

/** A page's line in a crawl's index: its host from the end, the time, then what the crawl saw. */
function lineOf(address: string, over: object = {}): string {
  const { hostname, pathname, search } = new URL(address);
  const host = hostname
    .replace(/^www\./, '')
    .split('.')
    .reverse()
    .join(',');
  const saw = { url: address, 'mime-detected': 'text/html', status: '200' };
  const at = { filename: 'crawl-data/a.warc.gz', offset: '4096', length: '900' };
  const said = JSON.stringify({ ...saw, ...at, ...over });
  return `${host})${pathname.toLowerCase()}${search} 20270301090000 ${said}`;
}
const isJob = (address: string) => {
  const { host, pathname } = new URL(address);
  return looksLikeJob(host, pathname);
};
const isList = (address: string) => {
  const { host, pathname } = new URL(address);
  return looksLikeList(host, pathname);
};
const all = async function* (lines: Iterable<string>) {
  await Promise.resolve();
  yield* lines;
};

const JOBS = [
  // Where a site has its jobs, in a few languages, on its own or in what it says of the company.
  'https://northwind.example/careers/night-pilot',
  'https://northwind.example/jobs/482137',
  'https://northwind.example/jobs/4821',
  'https://northwind.example/jobs/pilot-2',
  'https://northwind.example/Career/Night-Pilot/',
  'https://northwind.example/en/careers/night-pilot',
  'https://northwind.example/en-gb/about-us/careers/night-pilot.html',
  'https://northwind.example/company/open-positions/night-pilot',
  'https://northwind.example/careers/sea/kelpwick/night-pilot',
  'https://northwind.example/job-openings/cook_2027',
  'https://northwind.example/current-vacancies/ships-cook',
  'https://northwind.example/work-with-us/ships-cook',
  'https://northwind.example/join-our-team/ships-cook',
  'https://northwind.example/career-opportunities/ships-cook',
  'https://northwind.example/karriere/schiffskoch-m-w-d',
  'https://northwind.example/stellenangebote/schiffskoch-m-w-d',
  'https://northwind.example/karriere/küchen-hilfe',
  'https://northwind.example/vacancies/ночной-лоцман',
  'https://northwind.example/vacatures/scheepskok-kelpwick',
  'https://northwind.example/offres-d-emploi/cuisinier-de-bord',
  'https://northwind.example/lediga-jobb/kock-till-sjoss',
  'https://northwind.example/trabajos/cocinera-de-barco',
  'https://northwind.example/id/karier/juru-masak-kapal',
  'https://northwind.example/vagas/cozinheiro-de-bordo',
  // Anywhere on a host that has nothing else.
  'https://careers.northwind.example/night-pilot',
  'https://www.jobs.northwind.example/night-pilot',
  'https://jobs.northwind.example/48213',
  'https://jobs.northwind.example/sea/kelpwick/night/ships-cook',
  'https://werkenbij.northwind.example/scheepskok-kelpwick',
  'https://karriere.northwind.example/de/position/482137',
];
const OTHERS = [
  'https://northwind.example/',
  'https://northwind.example/careers',
  'https://northwind.example/careers/',
  // One word can be anything there: a town, or a part of the company.
  'https://northwind.example/careers/kelpwick',
  'https://northwind.example/karriere/föhrhafen',
  'https://northwind.example/vacancies/лоцман',
  'https://northwind.example/jobs/213',
  'https://northwind.example/careers/2027',
  'https://northwind.example/careers/apply-now',
  'https://northwind.example/careers/our-culture',
  'https://northwind.example/careers/life-at-northwind',
  'https://northwind.example/careers/privacy-policy',
  'https://northwind.example/careers/sea/kelpwick/night/ships-cook',
  'https://northwind.example/blog/careers/night-pilot',
  'https://northwind.example/blog/night-pilot',
  'https://northwind.example/careers-advice/night-pilot',
  'https://careers.northwind.example/how-we-hire',
  'https://careers.northwind.example/',
  // A host that only has the word in it.
  'https://northwindjobs.example/night-pilot',
  'https://workshops.example/night-pilot',
];

/** The pages that list a site's jobs, and some that only might by the words in them. */
const LISTS = [
  'https://northwind.example/careers',
  'https://northwind.example/careers/',
  'https://northwind.example/Careers.html',
  'https://northwind.example/en/jobs',
  'https://northwind.example/en-gb/about-us/careers.php',
  'https://northwind.example/company/open-positions/',
  'https://northwind.example/karriere',
  'https://northwind.example/offres-d-emploi',
  'https://northwind.example/vacatures/',
  'https://careers.northwind.example/',
  'https://www.jobs.northwind.example/',
];
const NO_LISTS = [
  'https://northwind.example/',
  'https://northwind.example/blog/careers',
  'https://northwind.example/careers-advice',
  'https://northwind.example/our-careers',
  'https://northwind.example/careers/our-culture',
  'https://careers.northwind.example/how-we-hire',
  'https://workshops.example/',
];

describe('a page of a crawl', () => {
  it('looks like a site’s list of jobs by where it is alone', () => {
    expect(LISTS.filter((address) => !isList(address))).toEqual([]);
    expect([...NO_LISTS, ...JOBS].filter(isList)).toEqual([]);
    const starts = new RegExp(MAY_BE_JOB);
    expect(LISTS.filter((address) => !starts.test(lineOf(address)))).toEqual([]);
  });

  it('looks like a job’s where a site has its jobs, and its name can be one', () => {
    expect(JOBS.filter((address) => !isJob(address))).toEqual([]);
    expect(OTHERS.filter(isJob)).toEqual([]);
  });

  it('that does is let by in an index, by how its line starts', () => {
    const starts = new RegExp(MAY_BE_JOB);
    expect(JOBS.filter((address) => !starts.test(lineOf(address)))).toEqual([]);
    const far = ['https://northwind.example/', 'https://northwind.example/blog/night-pilot'];
    expect(far.filter((address) => starts.test(lineOf(address)))).toEqual([]);
  });

  it('is told by its name as it stands where that can’t be decoded', () => {
    expect(isJob('https://northwind.example/jobs/night-pilot-100%')).toBe(true);
    expect(isJob('https://northwind.example/jobs/pilot%')).toBe(false);
  });
});

describe('the sites with jobs', () => {
  const found = (...lines: string[]) => sitesWithJobs(all(lines));

  it('are by their hosts, each with where the crawl has its pages', async () => {
    const [pilot, cook] = ['careers/night-pilot', 'careers/ships-cook'];
    const sites = await found(
      lineOf(`https://northwind.example/${pilot}`),
      lineOf('https://northwind.example/blog/night-pilot'),
      lineOf(`https://northwind.example/${cook}`, { offset: '5000', length: '77' }),
      lineOf(`https://www.kelpline.example/${pilot}`),
    );
    const at = { file: 'crawl-data/a.warc.gz', from: 4096, length: 900 };
    expect(sites).toEqual([
      {
        host: 'northwind.example',
        pages: 2,
        some: [
          { ...at, address: `https://northwind.example/${pilot}` },
          { ...at, address: `https://northwind.example/${cook}`, from: 5000, length: 77 },
        ],
      },
      {
        host: 'www.kelpline.example',
        pages: 1,
        some: [{ ...at, address: `https://www.kelpline.example/${pilot}` }],
      },
    ]);
  });

  it('have their list too, the one with the shortest address', async () => {
    const sites = await found(
      lineOf('https://northwind.example/en/careers', { offset: '100' }),
      lineOf('https://northwind.example/careers', { offset: '200' }),
      lineOf('https://northwind.example/careers/night-pilot'),
      lineOf('https://northwind.example/company/jobs', { offset: '300' }),
      lineOf('https://quiet.example/jobs', { offset: '400' }),
      lineOf('https://quiet.example/jobs/our-culture'),
      lineOf('https://klp.example/jobs', { status: '404' }),
    );
    const at = { file: 'crawl-data/a.warc.gz', length: 900 };
    expect(sites).toEqual([
      {
        host: 'northwind.example',
        pages: 1,
        some: [{ ...at, address: 'https://northwind.example/careers/night-pilot', from: 4096 }],
        list: { ...at, address: 'https://northwind.example/careers', from: 200 },
      },
      {
        ...{ host: 'quiet.example', pages: 0, some: [] },
        list: { ...at, address: 'https://quiet.example/jobs', from: 400 },
      },
    ]);
  });

  it('are by pages alone that were there, and that are pages', async () => {
    const address = 'https://northwind.example/careers/night-pilot';
    const none = [
      lineOf(address, { status: '404' }),
      lineOf(address, { status: '301' }),
      lineOf(address, { 'mime-detected': 'application/pdf' }),
      lineOf(address, { 'mime-detected': undefined }),
      lineOf(address, { url: 'https://' }),
      lineOf(address).slice(0, -9),
      '',
    ];
    expect(await found(...none)).toEqual([]);
    expect(
      await found(...none, lineOf(address, { 'mime-detected': 'application/xhtml+xml' })),
    ).toHaveLength(1);
  });

  it('have a few pages from all over them', async () => {
    const kept = async (many: number) => {
      const pages = Array.from({ length: many }, (_, i) =>
        lineOf(`https://northwind.example/jobs/${String(100_001 + i)}`),
      );
      const [site] = await found(...pages);
      expect(site?.pages).toBe(many);
      return site?.some.map(({ address }) => Number(address.slice(-4)));
    };
    expect(await kept(2)).toEqual([1, 2]);
    expect(await kept(7)).toEqual([1, 2, 3]);
    expect(await kept(8)).toEqual([2, 3, 8]);
    expect(await kept(700)).toEqual([32, 128, 512]);
  });
});
