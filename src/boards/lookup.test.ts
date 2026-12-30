import { describe, expect, it } from 'vitest';
import { ask, askPage, findOnBoards, listAt, listedOn, onItsBoard, readList } from './lookup';
import { feed, item } from './teamtailor.fixture';

/* Made-up employers, and answers shaped as each board's public API gives them. */

const JOB = '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c';

/** The address a request is for. */
const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

/** A stand-in for the network: an answer an address, 404 for any other, and what was asked. */
function boards(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const send: typeof fetch = (input, init) => {
    const address = addressOf(input);
    asked.push(address);
    // No cookie goes to a job board: nothing says who is looking.
    expect(init?.credentials).toBe('omit');
    const answer = answers[address];
    return Promise.resolve(
      answer === undefined
        ? new Response('Not Found', { status: 404 })
        : new Response(typeof answer === 'string' ? answer : JSON.stringify(answer)),
    );
  };
  return { send, asked };
}

describe('finding a listing on the employers’ boards', () => {
  it('finds the job on the board that answers to the company’s name and holds its title', async () => {
    const { send, asked } = boards({
      'https://api.lever.co/v0/postings/northwind-freight?mode=json': [
        { id: 'a1', text: 'Route Clerk', categories: { location: 'Ystad, Sweden' } },
        { id: JOB, text: 'Fleet Planner', categories: { location: 'Ystad, Sweden' } },
      ],
    });

    expect(
      await findOnBoards({ company: 'Northwind Freight', title: 'Fleet Planner (Remote)' }, send),
    ).toEqual([
      {
        posting: { board: 'lever', company: 'northwind-freight', job: JOB, applying: false },
        title: 'Fleet Planner',
        place: 'Ystad, Sweden',
      },
    ]);
    // The first guess was asked of every board, and the second no further than the one that had it.
    expect(asked).toEqual([
      'https://api.ashbyhq.com/posting-api/job-board/northwindfreight?includeCompensation=true',
      'https://api.lever.co/v0/postings/northwindfreight?mode=json',
      'https://boards-api.greenhouse.io/v1/boards/northwindfreight/jobs',
      'https://apply.workable.com/api/v1/widget/accounts/northwindfreight?details=true',
      'https://api.ashbyhq.com/posting-api/job-board/northwind-freight?includeCompensation=true',
      'https://api.lever.co/v0/postings/northwind-freight?mode=json',
    ]);
  });

  it('gives every posting of a title an employer lists a place, or the one in the listing’s town', async () => {
    const { send } = boards({
      'https://api.lever.co/v0/postings/brightwater?mode=json': [
        { id: 'a1', text: 'Fleet Planner', categories: { location: 'Ystad, Sweden' } },
        { id: 'a2', text: 'Fleet Planner', categories: { location: 'Harbourtown, Ireland' } },
        { id: 'a3', text: 'Route Clerk', categories: { location: 'Ystad, Sweden' } },
      ],
    });
    const jobs = async (place?: string) =>
      (
        await findOnBoards(
          {
            company: 'Brightwater',
            title: 'Fleet Planner',
            ...(place === undefined ? {} : { place }),
          },
          send,
        )
      ).map(({ posting, place: where }) => [posting.job, where]);

    // No place on the listing: both, for the person to pick from.
    expect(await jobs()).toEqual([
      ['a1', 'Ystad, Sweden'],
      ['a2', 'Harbourtown, Ireland'],
    ]);
    // The listing's town, however the rest of its place is written.
    expect(await jobs('Harbourtown')).toEqual([['a2', 'Harbourtown, Ireland']]);
    expect(await jobs('ystad, SE')).toEqual([['a1', 'Ystad, Sweden']]);
    // A place the board doesn't have says nothing: both again.
    expect(await jobs('Remote')).toHaveLength(2);
  });

  it('takes a town only as one of the parts a board writes a place in, never as letters inside another', async () => {
    const { send } = boards({
      'https://api.lever.co/v0/postings/brightwater?mode=json': [
        { id: 'b1', text: 'Fleet Planner', categories: { location: 'Atlanta, GA' } },
        { id: 'b2', text: 'Fleet Planner', categories: { location: 'New York, NY' } },
        { id: 'b3', text: 'Fleet Planner', categories: { location: 'York, United Kingdom' } },
        { id: 'b4', text: 'Fleet Planner', categories: { location: 'Remote - Harbourtown' } },
      ],
    });
    const jobs = async (place: string) =>
      (await findOnBoards({ company: 'Brightwater', title: 'Fleet Planner', place }, send)).map(
        ({ posting }) => posting.job,
      );

    // "LA" is in "Atlanta" and "York" is in "New York": neither is that town.
    expect(await jobs('LA')).toEqual(['b1', 'b2', 'b3', 'b4']);
    expect(await jobs('York, UK')).toEqual(['b3']);
    expect(await jobs('New York')).toEqual(['b2']);
    // A board that writes the town second.
    expect(await jobs('Harbourtown, Ireland')).toEqual(['b4']);
  });

  it('reads each board’s own shape, and where each says a job is', async () => {
    const found = async (address: string, answer: unknown) =>
      findOnBoards(
        { company: 'Brightwater', title: 'Fleet Planner' },
        boards({ [address]: answer }).send,
      );

    expect(
      await found(
        'https://api.ashbyhq.com/posting-api/job-board/brightwater?includeCompensation=true',
        {
          apiVersion: '1',
          jobs: [{ id: JOB, title: 'Fleet Planner', location: 'Ystad', isListed: true }],
        },
      ),
    ).toEqual([
      {
        posting: { board: 'ashby', company: 'brightwater', job: JOB, applying: false },
        title: 'Fleet Planner',
        place: 'Ystad',
      },
    ]);
    expect(
      await found('https://boards-api.greenhouse.io/v1/boards/brightwater/jobs', {
        jobs: [{ id: 4417702, title: 'Fleet Planner', location: { name: 'Ystad, Sweden' } }],
        meta: { total: 1 },
      }),
    ).toEqual([
      {
        posting: { board: 'greenhouse', company: 'brightwater', job: '4417702', applying: false },
        title: 'Fleet Planner',
        place: 'Ystad, Sweden',
      },
    ]);
    expect(
      await found('https://apply.workable.com/api/v1/widget/accounts/brightwater?details=true', {
        name: 'Brightwater',
        jobs: [
          {
            shortcode: '7C1D2E3F4A',
            title: 'Fleet Planner',
            city: 'Ystad',
            state: '',
            country: 'Sweden',
          },
        ],
      }),
    ).toEqual([
      {
        posting: { board: 'workable', company: 'brightwater', job: '7C1D2E3F4A', applying: false },
        title: 'Fleet Planner',
        place: 'Ystad, Sweden',
      },
    ]);
  });

  it('finds nothing when a board answers to the name and holds no such job: a name alone is no proof', async () => {
    const { send, asked } = boards({
      'https://api.ashbyhq.com/posting-api/job-board/brightwater?includeCompensation=true': {
        jobs: [{ id: JOB, title: 'Harbour Pilot' }],
      },
    });

    expect(await findOnBoards({ company: 'Brightwater', title: 'Fleet Planner' }, send)).toEqual(
      [],
    );
    expect(asked).toHaveLength(4);
  });

  it('leaves out a job a board has taken off its list', async () => {
    const { send } = boards({
      'https://api.ashbyhq.com/posting-api/job-board/brightwater?includeCompensation=true': {
        jobs: [{ id: JOB, title: 'Fleet Planner', isListed: false }],
      },
    });

    expect(await findOnBoards({ company: 'Brightwater', title: 'Fleet Planner' }, send)).toEqual(
      [],
    );
  });

  it('guesses at no employer’s name on Recruitee or Teamtailor', async () => {
    const { send, asked } = boards({
      'https://brightwater.recruitee.com/api/offers/': {
        offers: [{ slug: 'fleet-planner', title: 'Fleet Planner' }],
      },
      'https://brightwater.teamtailor.com/jobs.rss?per_page=1000': feed([item()]),
    });
    expect(await findOnBoards({ company: 'Brightwater', title: 'Fleet Planner' }, send)).toEqual(
      [],
    );
    expect(asked).toHaveLength(4);
  });

  it('goes on past a board that answers with something else, or not at all', async () => {
    const { send } = boards({
      'https://api.ashbyhq.com/posting-api/job-board/brightwater?includeCompensation=true':
        '<html>Just a moment</html>',
      'https://api.lever.co/v0/postings/brightwater?mode=json': { jobs: 'not a list' },
      'https://boards-api.greenhouse.io/v1/boards/brightwater/jobs': {
        jobs: [{ id: 7, title: 'Fleet Planner' }],
      },
    });
    const failing: typeof fetch = (input, init) =>
      addressOf(input).includes('workable')
        ? Promise.reject(new Error('offline'))
        : send(input, init);

    expect(
      await findOnBoards({ company: 'Brightwater', title: 'Fleet Planner' }, failing),
    ).toMatchObject([{ posting: { board: 'greenhouse', job: '7' }, place: '' }]);
    expect(await findOnBoards({ company: 'The Company', title: 'Fleet Planner' }, send)).toEqual(
      [],
    );
  });
});

describe('a job posted at several places', () => {
  /** The places of the one job in a board's answer. */
  const places = (...answer: Parameters<typeof readList>) => readList(...answer)?.[0]?.places;

  it('has every one on Ashby, each with its country', () => {
    const at = (location: string, country?: string) => ({
      location,
      ...(country !== undefined && { address: { postalAddress: { addressCountry: country } } }),
    });
    const job = { id: JOB, title: 'Fleet Planner' };
    expect(
      places('ashby', {
        jobs: [
          {
            ...job,
            ...at('Harbour House ', 'Sweden'),
            secondaryLocations: [at('Oslo, Norway', 'Norway'), at('Columbus', 'US'), at('Remote')],
          },
        ],
      }),
    ).toEqual(['Harbour House, Sweden', 'Oslo, Norway', 'Columbus, US', 'Remote']);
    // One place, whose country the board gives apart.
    expect(places('ashby', { jobs: [{ ...job, ...at('Ystad', 'Sweden') }] })).toEqual([
      'Ystad, Sweden',
    ]);
    // Nothing the job's own line doesn't say.
    expect(places('ashby', { jobs: [{ ...job, ...at('Ystad, Sweden', 'Sweden') }] })).toBe(
      undefined,
    );
    expect(places('ashby', { jobs: [{ ...job, ...at('Ystad') }] })).toBe(undefined);
  });

  it('has every one on Lever and on Workable', () => {
    const lever = (allLocations: unknown) => [
      { id: JOB, text: 'Fleet Planner', categories: { location: 'Ystad', allLocations } },
    ];
    expect(places('lever', lever(['Ystad', 'Oslo']))).toEqual(['Ystad', 'Oslo']);
    expect(places('lever', lever(['Ystad']))).toBe(undefined);

    const [city, country] = ['Ystad', 'Sweden'];
    const workable = (locations: unknown) => ({
      jobs: [{ shortcode: '7C1D2E3F4A', title: 'Fleet Planner', city, country, locations }],
    });
    expect(
      places(
        'workable',
        workable([
          { city, country },
          { region: 'Oslo', country: 'Norway' },
        ]),
      ),
    ).toEqual(['Ystad, Sweden', 'Oslo, Norway']);
    expect(places('workable', workable([{ city, country }]))).toBe(undefined);
  });

  it('is once in Workable’s list, which has one again for each of its places', () => {
    const row = (shortcode: string, city: string, locations?: unknown) => ({
      shortcode,
      title: 'Fleet Planner',
      city,
      country: 'Sweden',
      locations,
    });
    const jobs = [
      row('7C1D2E3F4A', 'Ystad', [{ city: 'Ystad', country: 'Sweden' }]),
      row('8D2E3F4A5B', 'Lund'),
      row('7C1D2E3F4A', 'Malmö'),
    ];
    expect(readList('workable', { jobs })).toEqual([
      {
        job: '7C1D2E3F4A',
        title: 'Fleet Planner',
        place: 'Ystad, Sweden',
        places: ['Ystad, Sweden', 'Malmö, Sweden'],
      },
      { job: '8D2E3F4A5B', title: 'Fleet Planner', place: 'Lund, Sweden' },
    ]);
  });

  it('has its posting from Greenhouse, where its list is given with them', () => {
    const job = { id: 7, title: 'Fleet Planner', updated_at: '2027-02-20T09:00:00Z' };
    const [given, not] =
      readList('greenhouse', {
        jobs: [{ ...job, content: '&lt;p&gt;Plan the fleet.&lt;/p&gt;' }, job],
      }) ?? [];
    expect(given).toEqual({
      ...not,
      posting: [{ markup: '&lt;p&gt;Plan the fleet.&lt;/p&gt;', escaped: true }],
    });
    expect(not).not.toHaveProperty('posting');
  });

  it('has its offices from Greenhouse, where its list is given with them', () => {
    const job = { id: 7, title: 'Fleet Planner', location: { name: 'Hybrid' } };
    const offices = (given: unknown) =>
      readList('greenhouse', { jobs: [{ ...job, offices: given }] })?.map((one) => one.offices);
    expect(
      offices([
        { name: 'Ystad HQ', location: 'Ystad, Sweden' },
        { name: 'Oslo, Norway', location: null },
        { name: ' ', location: '' },
      ]),
    ).toEqual([['Ystad, Sweden', 'Oslo, Norway']]);
    expect(offices([])).toEqual([undefined]);
    expect(offices('Ystad')).toEqual([undefined]);
    expect(offices(undefined)).toEqual([undefined]);
  });

  it('is still listed where its places come in a shape that isn’t known', () => {
    const job = { id: JOB, title: 'Fleet Planner', location: 'Ystad' };
    expect(
      readList('ashby', { jobs: [{ ...job, address: 'Quay 4', secondaryLocations: 'Oslo' }] }),
    ).toEqual([{ job: JOB, title: 'Fleet Planner', place: 'Ystad' }]);
  });
});

describe('an employer’s list', () => {
  it('is at its board’s own address, on Lever’s EU host for an employer there', () => {
    expect(listAt('greenhouse', 'north & wind')).toBe(
      'https://boards-api.greenhouse.io/v1/boards/north%20%26%20wind/jobs',
    );
    expect(listAt('lever', 'northwind')).toBe(
      'https://api.lever.co/v0/postings/northwind?mode=json',
    );
    expect(listAt('lever', 'northwind', true)).toBe(
      'https://api.eu.lever.co/v0/postings/northwind?mode=json',
    );
    expect(listAt('greenhouse', 'northwind', true)).toBe(
      'https://boards-api.greenhouse.io/v1/boards/northwind/jobs',
    );
    expect(listAt('workday', 'northwind')).toBe(undefined);
    expect(listAt('ashby', 'northwind', true)).toBe(undefined);
  });

  it('is nothing where the board has none to read, and asks for nothing', async () => {
    const { send, asked } = boards({});
    expect(await listedOn('workday', 'northwind', send)).toBe(undefined);
    expect(asked).toEqual([]);
    expect(readList('workday', { jobs: [] })).toBe(undefined);
    expect(readList('lever', { jobs: [] })).toBe(undefined);
  });
});

describe('asking a board', () => {
  it('takes a board that doesn’t answer in time as not answering', async () => {
    // A board that never answers, until it's given up on.
    const silent: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Gave up waiting', 'TimeoutError'));
        });
      });

    expect(
      await ask('https://api.ashbyhq.com/posting-api/job-board/practice-studio', silent, 20),
    ).toBeUndefined();
  });
});

describe('asking for a page', () => {
  /** A page's words with ü and ö in them, as one byte each: in windows-1252, not in UTF-8. */
  const bytes = (head: string) =>
    Uint8Array.from(`${head}<p>F\u00fcr K\u00f6che</p>`, (letter) => letter.charCodeAt(0));
  const read = (body: BodyInit, type = 'text/html') =>
    askPage('https://jobs.northwind.example/41', () =>
      Promise.resolve(new Response(body, { headers: { 'content-type': type } })),
    );

  it('reads it in the letters its answer says it’s in, or its own head', async () => {
    const said = '<meta charset="utf-8">';
    expect(await read(bytes(said), 'text/html; charset=ISO-8859-1')).toBe(
      `${said}<p>Für Köche</p>`,
    );
    const head = '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">';
    expect(await read(bytes(head))).toBe(`${head}<p>Für Köche</p>`);
  });

  it('reads it in UTF-8 where it says none, or none there is', async () => {
    const page = '<script charset="windows-1252"></script><p>Für Köche</p>';
    expect(await read(page)).toBe(page);
    expect(await read(page, 'text/html; charset=kelp-8')).toBe(page);
  });
});

describe('a posting, as its own board lists it', () => {
  it('is the job its board lists under the posting’s own name, on Lever’s EU host for an EU posting', async () => {
    const { send, asked } = boards({
      'https://api.eu.lever.co/v0/postings/northwind-freight?mode=json': [
        { id: JOB, text: 'Fleet Planner', categories: { location: 'Ystad, Sweden' } },
      ],
    });
    const posting = {
      board: 'lever' as const,
      company: 'northwind-freight',
      job: JOB,
      applying: true,
      eu: true as const,
    };

    expect(await onItsBoard(posting, send)).toEqual({
      posting,
      title: 'Fleet Planner',
      place: 'Ystad, Sweden',
    });
    expect(asked).toEqual(['https://api.eu.lever.co/v0/postings/northwind-freight?mode=json']);
  });

  it('is nothing where the board doesn’t list it, has no list fillfree reads, or isn’t asked', async () => {
    const { send, asked } = boards({
      'https://api.lever.co/v0/postings/northwind-freight?mode=json': [],
    });

    expect(
      await onItsBoard(
        { board: 'lever', company: 'northwind-freight', job: JOB, applying: true },
        send,
      ),
    ).toBeUndefined();
    expect(
      await onItsBoard(
        { board: 'workday', company: 'northwind', job: 'R-1', applying: false },
        send,
      ),
    ).toBeUndefined();
    expect(asked).toEqual(['https://api.lever.co/v0/postings/northwind-freight?mode=json']);
  });
});
