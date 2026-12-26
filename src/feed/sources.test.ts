import { describe, expect, it } from 'vitest';
import { postingAt } from '../boards/posting';
import { position, positions } from '../boards/personio.fixture';
import { feed, feedAnswer, item } from '../boards/teamtailor.fixture';
import { employerBoard } from './employer-board';
import { heardOn } from '../questions/heard';
import { sourceName } from './names';
import { REMOTE_OK } from './remote-ok';
import { EVERY_20_MINUTES } from './source';

/* Made-up jobs, in the shapes each source's public API gave on 2026-12-01. */

/** A stand-in for the network: an answer an address, 404 for any other, and what was asked. */
function network(answers: Record<string, unknown> = {}) {
  const asked: { address: string; credentials?: RequestCredentials }[] = [];
  const send: typeof fetch = (input, init) => {
    const address =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    asked.push({ address, credentials: init?.credentials });
    const answer = answers[address];
    return Promise.resolve(
      answer === undefined
        ? new Response('Not Found', { status: 404 })
        : typeof answer === 'string'
          ? feedAnswer(answer)
          : new Response(JSON.stringify(answer)),
    );
  };
  return { send, asked };
}

const NORTHWIND = { name: 'northwind-freight', company: 'Northwind Freight' };

/**
 * Each board's public list of an employer's jobs, as its API gave one on 2026-12-01: where it's
 * asked, and one made-up job and one it can't show (no title, or taken off its list). The job's
 * date, way of working and pay are in the shapes each gave on 2026-12-10, and `facts` is what's
 * kept of them.
 */
const BOARDS = {
  greenhouse: {
    at: 'https://boards-api.greenhouse.io/v1/boards/northwind-freight/jobs',
    answer: {
      jobs: [
        {
          id: 4417702,
          title: 'Fleet Planner',
          company_name: 'Northwind Freight',
          location: { name: 'Ystad, Sweden' },
          absolute_url: 'https://job-boards.greenhouse.io/northwind-freight/jobs/4417702',
          updated_at: '2026-11-30T10:00:00-05:00',
          first_published: '2026-11-28T09:00:00-05:00',
        },
        { id: 4417703, title: ' ', location: { name: 'Ystad' } },
      ],
      meta: { total: 2 },
    },
    page: 'https://job-boards.greenhouse.io/northwind-freight/jobs/4417702',
    job: '4417702',
    facts: { postedAt: Date.UTC(2026, 10, 28, 14) },
    // Its list gives no posting with each job, only when it last changed, and it's fetched apart.
    posting: {
      posting: { revision: '2026-11-30T10:00:00-05:00', fetch: expect.any(Function) as unknown },
    },
  },
  lever: {
    at: 'https://api.lever.co/v0/postings/northwind-freight?mode=json',
    answer: [
      {
        id: '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
        text: 'Fleet Planner',
        categories: { location: 'Ystad, Sweden', team: 'Routes', commitment: 'Full-time' },
        hostedUrl: 'https://jobs.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
        createdAt: Date.UTC(2026, 10, 27, 9),
        workplaceType: 'hybrid',
        salaryRange: { currency: 'SEK', interval: 'per-month-salary', min: 42000, max: 48000 },
        description: '<p>Plan the routes.</p>',
        lists: [{ text: 'What you bring: ', content: '<li>Tidal modelling</li>' }],
        additional: '<p>Ystad office.</p>',
      },
      { id: '9a8b7c6d-0000-4000-8000-000000000001', text: '', categories: {} },
    ],
    page: 'https://jobs.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
    job: '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
    facts: {
      postedAt: Date.UTC(2026, 10, 27, 9),
      workplace: 'hybrid',
      pay: { currency: 'SEK', min: 42000, max: 48000, per: 'month' },
    },
    posting: {
      posting: [
        { markup: '<p>Plan the routes.</p>' },
        { markup: '<li>Tidal modelling</li>', under: ['What you bring'] },
        { markup: '<p>Ystad office.</p>' },
      ],
    },
  },
  ashby: {
    at: 'https://api.ashbyhq.com/posting-api/job-board/northwind-freight?includeCompensation=true',
    answer: {
      apiVersion: '1',
      jobs: [
        {
          id: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
          title: 'Fleet Planner',
          location: 'Ystad, Sweden',
          // Its other places aren't the feed's: a job there has one line for its place.
          secondaryLocations: [{ location: 'Oslo, Norway' }],
          isListed: true,
          jobUrl: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
          publishedAt: '2026-11-29T08:41:19.683+00:00',
          isRemote: false,
          workplaceType: 'OnSite',
          descriptionHtml: '<h2>What you bring</h2><ul><li>Tidal modelling</li></ul>',
          compensation: {
            compensationTierSummary: 'SEK 520K – 600K',
            scrapeableCompensationSalarySummary: 'SEK 520K - 600K',
            summaryComponents: [
              {
                compensationType: 'EquityPercentage',
                interval: 'NONE',
                currencyCode: null,
                minValue: null,
                maxValue: null,
              },
              {
                compensationType: 'Salary',
                interval: '1 YEAR',
                currencyCode: 'SEK',
                minValue: 520000,
                maxValue: 600000,
              },
            ],
          },
        },
        { id: '7c1d2e3f-0000-4c6d-8e9f-000000000002', title: 'Deck Hand', isListed: false },
      ],
    },
    page: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
    job: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
    facts: {
      postedAt: Date.UTC(2026, 10, 29, 8, 41, 19, 683),
      workplace: 'onsite',
      pay: { currency: 'SEK', min: 520000, max: 600000, per: 'year' },
    },
    posting: {
      posting: [{ markup: '<h2>What you bring</h2><ul><li>Tidal modelling</li></ul>' }],
    },
  },
  workable: {
    at: 'https://apply.workable.com/api/v1/widget/accounts/northwind-freight?details=true',
    answer: {
      name: 'Northwind Freight',
      jobs: [
        {
          shortcode: 'A1B2C3D4E5',
          title: 'Fleet Planner',
          city: 'Ystad',
          state: '',
          country: 'Sweden',
          url: 'https://apply.workable.com/j/A1B2C3D4E5',
          published_on: '2026-11-26',
          telecommuting: true,
          description: '<p><strong>Requirements</strong></p><ul><li>Tidal modelling</li></ul>',
        },
        { shortcode: 'F6G7H8I9J0', title: '' },
      ],
    },
    page: 'https://apply.workable.com/northwind-freight/j/A1B2C3D4E5/',
    job: 'A1B2C3D4E5',
    facts: { postedAt: Date.UTC(2026, 10, 26), workplace: 'remote' },
    posting: {
      posting: [
        { markup: '<p><strong>Requirements</strong></p><ul><li>Tidal modelling</li></ul>' },
      ],
    },
  },
  recruitee: {
    at: 'https://northwind-freight.recruitee.com/api/offers/',
    answer: {
      offers: [
        {
          slug: 'fleet-planner',
          title: 'Fleet Planner',
          locations: [{ city: 'Ystad', state: 'Skåne', country: 'Sverige', country_code: 'SE' }],
          published_at: '2026-11-25 10:30:00 UTC',
          remote: false,
          hybrid: false,
          on_site: true,
          salary: { min: '42000', max: null, period: 'month', currency: 'SEK' },
          description: '<p>Plan the routes.</p>',
          requirements: '<ul><li>Tidal modelling</li></ul>',
        },
        { slug: 'deck-hand', title: ' ' },
      ],
    },
    page: 'https://northwind-freight.recruitee.com/o/fleet-planner',
    job: 'fleet-planner',
    facts: {
      postedAt: Date.UTC(2026, 10, 25, 10, 30),
      workplace: 'onsite',
      pay: { currency: 'SEK', min: 42000, per: 'month' },
    },
    posting: {
      posting: [
        { markup: '<p>Plan the routes.</p>' },
        { markup: '<ul><li>Tidal modelling</li></ul>', under: ['Requirements'] },
      ],
    },
  },
  teamtailor: {
    at: 'https://northwind-freight.teamtailor.com/jobs.rss?per_page=1000',
    answer: feed([
      item(),
      item({ link: 'https://northwind-freight.teamtailor.com/jobs/4417703-deckhand', title: ' ' }),
    ]),
    page: 'https://northwind-freight.teamtailor.com/jobs/4417702',
    job: '4417702',
    facts: { postedAt: Date.UTC(2026, 10, 25, 10, 30), workplace: 'hybrid' },
    posting: { posting: [{ markup: '<p>Plan the routes.</p>' }] },
  },
  personio: {
    at: 'https://northwind-freight.jobs.personio.de/xml?language=en',
    answer: positions([
      position({ name: 'Fleet Planner', offices: ['Ystad, Sweden', 'Hybrid'] }),
      position({ id: '2904418', name: ' ' }),
    ]),
    page: 'https://northwind-freight.jobs.personio.de/job/2904417',
    job: '2904417',
    facts: { postedAt: Date.UTC(2026, 10, 25, 10, 30), workplace: 'hybrid' },
    posting: {
      posting: [{ markup: '<p>Plan the routes.</p>', under: ['What you’ll do'] }],
    },
  },
} as const;

describe('an employer’s own board, as a source of the feed', () => {
  for (const [board, { at, answer, page, job, facts, posting }] of Object.entries(BOARDS)) {
    const feedBoard = board as keyof typeof BOARDS;

    it(`gives an employer’s ${board} jobs, each linked to its own page there and with what it says of it and its posting, and asks with no cookies`, async () => {
      const { send, asked } = network({ [at]: answer });
      const source = employerBoard({ board: feedBoard, ...NORTHWIND });

      const jobs = await source.jobs(send);

      expect(source.id).toBe(board);
      // Its pace is its own, apart from every other employer on the board.
      expect(source.key).toBe(`${board}:northwind-freight`);
      expect(source.terms).toMatchObject({
        linksBack: false,
        fetchEvery: EVERY_20_MINUTES,
        key: 'none',
        links: 'employer',
      });
      expect(jobs).toEqual([
        {
          source: board,
          sourceId: `northwind-freight/${job}`,
          title: 'Fleet Planner',
          company: 'Northwind Freight',
          place: 'Ystad, Sweden',
          listing: page,
          ...facts,
          ...posting,
        },
      ]);
      // The page is the employer's own posting, as fillfree reads a board's addresses.
      expect(postingAt(page)).toMatchObject({ board, company: 'northwind-freight', job });
      expect(asked).toEqual([{ address: at, credentials: 'omit' }]);
    });
  }

  it('fetches a Greenhouse job’s posting a job at a time, and past twenty, its whole list once', async () => {
    const list = 'https://boards-api.greenhouse.io/v1/boards/northwind-freight/jobs';
    const ids = Array.from({ length: 23 }, (_, at) => 4417700 + at);
    const { send, asked } = network({
      [list]: { jobs: ids.map((id) => ({ id, title: 'Fleet Planner', updated_at: 'today' })) },
      ...Object.fromEntries(
        ids.map((id) => [
          `${list}/${String(id)}`,
          { content: `&lt;p&gt;Job ${String(id)}&lt;/p&gt;` },
        ]),
      ),
      [`${list}?content=true`]: {
        jobs: ids.map((id) => ({ id, content: `&lt;p&gt;All, ${String(id)}&lt;/p&gt;` })),
      },
    });
    const jobs = await employerBoard({ board: 'greenhouse', ...NORTHWIND }).jobs(send);

    const fetched = [];
    for (const { posting } of jobs) {
      if (posting === undefined || !('fetch' in posting)) throw new Error('No posting to fetch.');
      fetched.push(await posting.fetch());
    }

    expect(fetched[0]).toEqual([{ markup: '&lt;p&gt;Job 4417700&lt;/p&gt;', escaped: true }]);
    expect(fetched[19]).toEqual([{ markup: '&lt;p&gt;Job 4417719&lt;/p&gt;', escaped: true }]);
    expect(fetched[20]).toEqual([{ markup: '&lt;p&gt;All, 4417720&lt;/p&gt;', escaped: true }]);
    expect(fetched[22]).toEqual([{ markup: '&lt;p&gt;All, 4417722&lt;/p&gt;', escaped: true }]);
    // The list, twenty jobs one by one, then the whole list with its postings once.
    expect(asked.map(({ address }) => address.replace(list, ''))).toEqual([
      '',
      ...ids.slice(0, 20).map((id) => `/${String(id)}`),
      '?content=true',
    ]);
  });

  it('gives a Greenhouse job’s posting no revision where its board gives no change time', async () => {
    const list = 'https://boards-api.greenhouse.io/v1/boards/northwind-freight/jobs';
    const { send } = network({ [list]: { jobs: [{ id: 4417702, title: 'Fleet Planner' }] } });
    const [job] = await employerBoard({ board: 'greenhouse', ...NORTHWIND }).jobs(send);
    expect(job?.posting).toEqual({ fetch: expect.any(Function) as unknown });
  });

  it('names each board as the feed shows it, and says it’s an employer’s own page', () => {
    expect(
      (
        ['greenhouse', 'lever', 'ashby', 'workable', 'recruitee', 'teamtailor', 'personio'] as const
      ).map((board) => [
        employerBoard({ board, ...NORTHWIND }).terms.name,
        sourceName(board),
        heardOn(board)?.words.en,
      ]),
    ).toEqual(
      ['Greenhouse', 'Lever', 'Ashby', 'Workable', 'Recruitee', 'Teamtailor', 'Personio'].map(
        (name) => [name, name, 'Your careers page'],
      ),
    );
  });

  it('asks Lever’s EU instance for an employer there, and links to its pages there', async () => {
    const eu = 'https://api.eu.lever.co/v0/postings/northwind-freight?mode=json';
    const { send } = network({ [eu]: BOARDS.lever.answer });

    const [only] = await employerBoard({ board: 'lever', ...NORTHWIND, eu: true }).jobs(send);

    expect(only?.listing).toBe(
      'https://jobs.eu.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
    );
  });

  it('links to the pages of an employer whose name has a space', async () => {
    const list =
      'https://api.ashbyhq.com/posting-api/job-board/northwind%20freight?includeCompensation=true';
    const { send } = network({ [list]: { jobs: [{ id: 'fp-1', title: 'Fleet Planner' }] } });

    const [only] = await employerBoard({
      board: 'ashby',
      ...NORTHWIND,
      name: 'northwind freight',
    }).jobs(send);

    expect(only?.listing).toBe('https://jobs.ashbyhq.com/northwind%20freight/fp-1');
  });

  it('links to Greenhouse’s EU pages for an employer there, whose list is with all the others', async () => {
    const list = 'https://boards-api.greenhouse.io/v1/boards/northwind-freight/jobs';
    const { send } = network({ [list]: { jobs: [{ id: 4417702, title: 'Fleet Planner' }] } });

    const [only] = await employerBoard({ board: 'greenhouse', ...NORTHWIND, eu: true }).jobs(send);

    expect(only?.listing).toBe(
      'https://job-boards.eu.greenhouse.io/northwind-freight/jobs/4417702',
    );
  });

  it('keeps a job whose date, way of working, pay or posting is in a shape it doesn’t know, without them', async () => {
    const [ashby] = BOARDS.ashby.answer.jobs;
    const [lever] = BOARDS.lever.answer;
    const odd = network({
      [BOARDS.ashby.at]: {
        jobs: [
          {
            ...ashby,
            publishedAt: 'last week',
            workplaceType: 'Flexible',
            compensation: { summaryComponents: 'on request' },
            descriptionHtml: { html: '<p>Plan the routes.</p>' },
          },
        ],
      },
      [BOARDS.lever.at]: [
        {
          ...lever,
          createdAt: -1,
          salaryRange: 'competitive',
          description: 42,
          lists: 'Tidal modelling',
          additional: null,
        },
      ],
    });

    const [fromAshby] = await employerBoard({ board: 'ashby', ...NORTHWIND }).jobs(odd.send);
    const [fromLever] = await employerBoard({ board: 'lever', ...NORTHWIND }).jobs(odd.send);

    expect(fromAshby).toEqual(expect.objectContaining({ title: 'Fleet Planner' }));
    expect(fromAshby).not.toHaveProperty('postedAt');
    expect(fromAshby).not.toHaveProperty('workplace');
    expect(fromAshby).not.toHaveProperty('pay');
    expect(fromAshby).not.toHaveProperty('posting');
    expect(fromLever).toEqual(
      expect.objectContaining({ title: 'Fleet Planner', workplace: 'hybrid' }),
    );
    expect(fromLever).not.toHaveProperty('postedAt');
    expect(fromLever).not.toHaveProperty('pay');
    expect(fromLever).not.toHaveProperty('posting');
  });

  it('gives nothing where the board doesn’t answer, or answers in a shape it doesn’t know', async () => {
    const source = employerBoard({ board: 'greenhouse', ...NORTHWIND });
    expect(await source.jobs(network().send)).toEqual([]);
    expect(await source.jobs(network({ [BOARDS.greenhouse.at]: { jobs: 'none' } }).send)).toEqual(
      [],
    );
  });
});

describe('Remote OK, as a source of the feed', () => {
  it('names itself and links back, as its terms ask, and gives its jobs past its terms entry', async () => {
    // When it was posted and its pay are as its API gave them on 2026-12-10.
    const { send } = network({
      'https://remoteok.com/api': [
        { last_updated: 1796059242, legal: 'Please link back to the URL on Remote OK.' },
        {
          id: '1138366',
          slug: 'remote-fleet-planner-northwind-1138366',
          position: 'Fleet Planner',
          company: 'Northwind Freight',
          location: 'Europe',
          url: 'https://remoteOK.com/remote-jobs/remote-fleet-planner-northwind-1138366',
          apply_url: 'https://remoteOK.com/remote-jobs/remote-fleet-planner-northwind-1138366',
          tags: ['harbour-planning'],
          date: '2026-12-09T18:40:16+00:00',
          epoch: Date.UTC(2026, 11, 9, 18, 40, 16) / 1000,
          salary_min: 70000,
          salary_max: 90000,
          description: '<p>Plan the routes from home.</p>',
        },
        {
          id: '1138367',
          position: 'Deck Hand',
          company: 'Northwind Freight',
          location: '',
          url: 'https://remoteOK.com/remote-jobs/remote-deck-hand-northwind-1138367',
          epoch: Date.UTC(2026, 11, 8) / 1000,
          salary_min: 0,
          salary_max: 0,
        },
      ],
    });

    expect(REMOTE_OK.terms).toEqual({
      name: 'Remote OK',
      linksBack: true,
      fetchEvery: EVERY_20_MINUTES,
      key: 'none',
      links: 'listing',
    });
    expect(await REMOTE_OK.jobs(send)).toEqual([
      {
        source: 'remote-ok',
        sourceId: '1138366',
        title: 'Fleet Planner',
        company: 'Northwind Freight',
        place: 'Europe',
        listing: 'https://remoteOK.com/remote-jobs/remote-fleet-planner-northwind-1138366',
        // Every job on it is remote, and its pay is in US dollars a year.
        postedAt: Date.UTC(2026, 11, 9, 18, 40, 16),
        workplace: 'remote',
        pay: { currency: 'USD', min: 70000, max: 90000, per: 'year' },
        posting: [{ markup: '<p>Plan the routes from home.</p>' }],
      },
      {
        source: 'remote-ok',
        sourceId: '1138367',
        title: 'Deck Hand',
        company: 'Northwind Freight',
        place: '',
        listing: 'https://remoteOK.com/remote-jobs/remote-deck-hand-northwind-1138367',
        // A pay of 0 is none listed.
        postedAt: Date.UTC(2026, 11, 8),
        workplace: 'remote',
      },
    ]);
  });

  it('gives nothing where it doesn’t answer', async () => {
    expect(await REMOTE_OK.jobs(network().send)).toEqual([]);
  });
});
