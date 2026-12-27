import { describe, expect, it } from 'vitest';
import {
  askStartupJob,
  readStartupJobs,
  readStartupJobsFeed,
  startupJobsAt,
  startupJobsId,
  startupJobsPage,
  startupJobsPay,
} from './startup-jobs';
import { apiPage, feedOf, inApi, inFeed } from './startup-jobs.fixture';

const NAME = 'dock-scheduler-kelpline-ports-7012345';
const fromApi = (said: Record<string, unknown>) =>
  readStartupJobs(apiPage([inApi(said)]))?.jobs[0]?.listed;
const fromFeed = (said: Parameters<typeof inFeed>[0]) =>
  readStartupJobsFeed(feedOf(inFeed(said)))?.[0];

describe('Startup Jobs’ API', () => {
  it('is asked for a country’s jobs in engineering, or every country’s, a page at a time', () => {
    const all = 'https://api.startup.jobs/v1/jobs?role=engineering&limit=50';
    expect(startupJobsAt()).toBe(all);
    expect(startupJobsAt('SE')).toBe(`${all}&country=SE`);
    expect(startupJobsAt('SE', 7012345)).toBe(`${all}&country=SE&starting_after=7012345`);
  });

  it('gives each job, by its address there as it was given', () => {
    const [one] = readStartupJobs(apiPage([inApi()]))?.jobs ?? [];
    expect(one).toEqual({
      employer: { name: 'kelpline-ports', company: 'Kelpline Ports' },
      listed: {
        job: `${NAME}?utm_source=mine&utm_medium=api`,
        title: 'Dock Scheduler',
        place: 'Ystad, Sweden',
        countries: ['SE'],
        postedAt: Date.parse('2026-12-26T10:21:30Z'),
        workplace: 'onsite',
        posting: [
          {
            markup:
              '<p>Plan the berths.</p>\n<p>Originally posted on ' +
              `<a href="https://startup.jobs/${NAME}">startup.jobs</a></p>`,
          },
        ],
      },
    });
    expect(startupJobsPage(one?.listed.job ?? '')).toBe(
      `https://startup.jobs/${NAME}?utm_source=mine&utm_medium=api`,
    );
  });

  it('says what the next page is asked for by, only where there’s one', () => {
    expect(readStartupJobs(apiPage([inApi()], 7012345))?.next).toBe(7012345);
    expect(readStartupJobs({ ...apiPage([], 7012345), has_more: false })).toEqual({
      jobs: [],
    });
  });

  it('reads pay by where the job is, where two countries write it alike', () => {
    const japan = { city: null, state: null, country: 'Japan', country_code: 'JP' };
    const { pay } = fromApi({ location: japan, salary: '¥1,300 per hour' }) ?? {};
    expect(pay).toEqual({ currency: 'JPY', min: 1300, max: 1300, per: 'hour' });
  });

  it('says a state only in the US, and nowhere twice', () => {
    const at = (city: string | null, state: string | null, country: string, code: string) =>
      fromApi({ location: { city, state, country, country_code: code } })?.place;
    expect(at('Kelpwick', 'Oregon', 'U.S.', 'US')).toBe('Kelpwick, Oregon, U.S.');
    expect(at('New York', 'New York', 'U.S.', 'US')).toBe('New York, U.S.');
    expect(at(null, 'Oregon', 'U.S.', 'US')).toBe('Oregon, U.S.');
    expect(at('Singapore', null, 'Singapore', 'SG')).toBe('Singapore');
    expect(at(null, null, 'Sweden', 'SE')).toBe('Sweden');
  });

  it('gives a job that says no more than it must', () => {
    for (const location of [null, undefined, 'Ystad', { country: null, country_code: null }]) {
      const bare = { location, published_at: null, workplace_type: null, description_html: null };
      expect(fromApi({ ...bare, salary: 40 })).toEqual({
        job: `${NAME}?utm_source=mine&utm_medium=api`,
        title: 'Dock Scheduler',
        place: '',
      });
    }
  });

  it('leaves out only the jobs it can’t read, and those with no address there', () => {
    const odd = [
      { title: '' },
      { url: 'https://startup.jobs.example/dock-scheduler-7012345' },
      { url: 'http://startup.jobs/dock-scheduler-7012345' },
      { url: 'https://startup.jobs/company/kelpline-ports' },
      { url: 'https://startup.jobs/go/dock-scheduler-7012345' },
      { url: 'https://startup.jobs/dock-scheduler?to=7012345' },
      { url: 'https://startup.jobs/dock-scheduler-7012345#apply' },
      { url: 'https://startup.jobs/dock-scheduler-7012345?utm_source=mine#apply' },
      { company: { name: 'Kelpline Ports' } },
      { company: { name: '', slug: 'kelpline-ports' } },
    ].map(inApi);
    expect(readStartupJobs(apiPage([...odd, inApi()]))?.jobs).toHaveLength(1);
    for (const one of odd)
      expect(readStartupJobs(apiPage([one])), JSON.stringify(one)).toBe(undefined);
    expect(readStartupJobs({ error: 'unauthorized' })).toBe(undefined);
  });

  it('gives one job’s posting, asked for by its number with a key', async () => {
    const sent: [unknown, RequestInit | undefined][] = [];
    const answering = (answer: () => Response) =>
      askStartupJob('7012345', 'sj_harbour', (address, init) => {
        sent.push([address, init]);
        return new Promise((resolve) => {
          resolve(answer());
        });
      });
    const one = inApi({ description_html: '<p>Plan the berths.</p>' });
    expect(await answering(() => Response.json({ data: one }))).toEqual({
      status: 200,
      posting: [{ markup: '<p>Plan the berths.</p>' }],
    });
    expect(sent).toEqual([
      [
        'https://api.startup.jobs/v1/jobs/7012345',
        expect.objectContaining({
          credentials: 'omit',
          headers: { authorization: 'Bearer sj_harbour' },
        }),
      ],
    ]);
    const closed = () => Response.json({ error: 'not found' }, { status: 404 });
    expect((await answering(closed)).status).toBe(404);
    // Neither is its posting, nor a sign that it's gone.
    expect((await answering(() => new Response('<html>'))).posting).toBeUndefined();
    const offline = () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await answering(offline)).toEqual({ status: 0 });
  });
});

describe('Startup Jobs’ feed', () => {
  it('gives each job, with whose it is from its title', () => {
    expect(readStartupJobsFeed(feedOf(inFeed()))).toEqual([
      {
        employer: { name: 'kelpline-ports', company: 'Kelpline Ports' },
        listed: {
          job: `${NAME}?utm_source=rss&utm_medium=feed`,
          title: 'Dock Scheduler',
          place: 'Ystad, Sweden',
          countries: ['SE'],
          postedAt: Date.parse('2026-12-25T22:03:08Z'),
        },
      },
    ]);
    const { employer, listed } =
      fromFeed({ title: 'Planner at Sea at Föhr &amp; Søn, Inc.' }) ?? {};
    expect(listed?.title).toBe('Planner at Sea');
    expect(employer).toEqual({ name: 'fohr-søn-inc', company: 'Föhr & Søn, Inc.' });
  });

  it('gives a job the same number as its API does', () => {
    const numbers = [fromApi({})?.job, fromFeed({})?.listed.job].map((job) =>
      startupJobsId(job ?? ''),
    );
    expect(numbers).toEqual(['7012345', '7012345']);
  });

  it('reads where a job is, how it’s worked and its pay from the end of its words', () => {
    const at = (end: string) => {
      const { place, countries, workplace, pay } = fromFeed({ end })?.listed ?? {};
      return [place, countries, workplace, pay?.min];
    };
    expect(at('Kelpwick, Oregon, U.S. · $41 – $51 per hour')).toEqual([
      ...['Kelpwick, Oregon, U.S.', ['US']],
      ...[undefined, 41],
    ]);
    expect(at('Remote, Ystad, Sweden')).toEqual(['Ystad, Sweden', ['SE'], 'remote', undefined]);
    expect(at('Remote, Sweden · €40.000 per year')).toEqual(['Sweden', ['SE'], 'remote', 40000]);
    expect(at('Remote · $48,000 per year')).toEqual(['', undefined, 'remote', 48000]);
    expect(at('Japan · ¥5,000,000 per year')).toEqual(['Japan', ['JP'], undefined, 5000000]);
    // Its words alone, where it says no place.
    expect(at('Remote work is not possible')).toEqual(['', undefined, undefined, undefined]);
    expect(at('Come and plan the berths, with us')).toEqual(['', undefined, undefined, undefined]);
  });

  it('leaves out a job with no address there, or that doesn’t say whose it is', () => {
    const odd = [{ link: 'https://kelpline.example/7012345' }, { title: 'Dock Scheduler' }];
    expect(readStartupJobsFeed(feedOf(...odd.map(inFeed), inFeed()))).toHaveLength(1);
    expect(readStartupJobsFeed(feedOf())).toEqual([]);
    expect(readStartupJobsFeed(feedOf(...odd.map(inFeed)))).toBe(undefined);
    for (const none of ['<html><p>Busy</p></html>', { jobs: [] }, undefined]) {
      expect(readStartupJobsFeed(none)).toBe(undefined);
    }
  });
});

describe('Startup Jobs’ pay', () => {
  it('is read in each currency, however its country writes a number', () => {
    for (const [words, currency, min, max, per, country] of [
      ['$100,443 per year', 'USD', 100443, 100443, 'year'],
      ['$41 – $51.50 per hour', 'USD', 41, 51.5, 'hour'],
      ['$90 per day', 'USD', 90, 90, 'day'],
      ['CAD $110,000 – CAD $160,000 per year', 'CAD', 110000, 160000, 'year'],
      ['AUD $240 per hour', 'AUD', 240, 240, 'hour'],
      ['NZ$81,673 – NZ$122,664 per year', 'NZD', 81673, 122664, 'year'],
      ['S$4,000 per month', 'SGD', 4000, 4000, 'month'],
      ['R$11.000 per month', 'BRL', 11000, 11000, 'month'],
      ['MEX$15,000 per month', 'MXN', 15000, 15000, 'month'],
      ['€3.888 – €5.549 per month', 'EUR', 3888, 5549, 'month'],
      ['€1.250,50 per week', 'EUR', 1250.5, 1250.5, 'week'],
      ['£35000 per year', 'GBP', 35000, 35000, 'year'],
      ['152 600 zł – 190 700 zł per year', 'PLN', 152600, 190700, 'year'],
      ['1\u00A0440\u00A0000 Kč per year', 'CZK', 1440000, 1440000, 'year'],
      ['R15 000 – R25 000 per month', 'ZAR', 15000, 25000, 'month'],
      ['₹1,350,500 per year', 'INR', 1350500, 1350500, 'year'],
      ['₱63,000 per month', 'PHP', 63000, 63000, 'month'],
      ['₪25,000 per month', 'ILS', 25000, 25000, 'month'],
      ['6,000 د.إ – 7,000 د.إ per month', 'AED', 6000, 7000, 'month'],
      ['CHF 65\u0027870 – CHF 122’330 per year', 'CHF', 65870, 122330, 'year'],
      ['877.140 DKK – 1.072.060 DKK per year', 'DKK', 877140, 1072060, 'year'],
      ['¥5,000,000 per year', 'JPY', 5000000, 5000000, 'year', 'JP'],
      ['¥15,000 – ¥19,000 per month', 'CNY', 15000, 19000, 'month', 'CN'],
    ] as const) {
      expect(startupJobsPay(words, country), words).toEqual({ currency, min, max, per });
    }
  });

  it('is left out where any of it can’t be read', () => {
    for (const words of [
      ...['', 'Competitive', '$100,000', '$100,000 per project', '– $90 per day'],
      ...['¥15,000 per month', '$90 – €100 per day', '฿90,000 per month', '$90 – $80 per day'],
    ]) {
      expect(startupJobsPay(words), words).toBe(undefined);
    }
  });
});
