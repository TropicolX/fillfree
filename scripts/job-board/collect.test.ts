import { describe, expect, it, vi } from 'vitest';
import { position, positions } from '../../src/boards/personio.fixture';
import { feed, item } from '../../src/boards/teamtailor.fixture';
import type { Employer } from '../../src/feed/employer-board';
import { sharesOf } from '../../src/job-board/job-asks';
import type { Answer, Ask } from './ask';
import { collect, keyOf, jobsFrom, type Held } from './collect';
import { megabytes, memoryHeld } from './memory.fixture';
import { readPosting } from './posting';

const NOW = Date.parse('2027-03-01T09:00:00Z');
const HOUR = 60 * 60 * 1000;

const NORTHWIND: Employer = { board: 'ashby', name: 'northwind', company: 'Northwind Freight' };
const HARBOUR: Employer = { board: 'greenhouse', name: 'harbour', company: 'Harbour Ferries' };
const BRIGHTWATER: Employer = {
  board: 'lever',
  name: 'brightwater',
  company: 'Brightwater',
  eu: true,
};

const at = {
  northwind: 'https://api.ashbyhq.com/posting-api/job-board/northwind?includeCompensation=true',
  harbour: 'https://boards-api.greenhouse.io/v1/boards/harbour/jobs?content=true',
  brightwater: 'https://api.eu.lever.co/v0/postings/brightwater?mode=json',
};

/** What boards answer, by address; any other has no such employer. */
const answering = (answers: Record<string, Answer>) =>
  vi.fn((address: string) => Promise.resolve<Answer>(answers[address] ?? { kind: 'gone' }));
const list = (data: unknown): Answer => ({ kind: 'answered', data });
const FAILED: Answer = { kind: 'failed', why: 'HTTP 503' };

const engineer = (id: string, location: string) => ({ id, title: 'Software Engineer', location });
const held = (readAt: number): Held => ({
  readAt,
  jobs: [
    {
      job: 'old',
      title: 'Software Engineer',
      places: ['Ystad, Sweden'],
      countries: ['SE'],
      regions: [],
      remote: false,
    },
  ],
});

describe('jobsFrom', () => {
  const [title, job] = ['Software Engineer', '7'];
  const where = async (listed: Partial<Parameters<typeof jobsFrom>[0][number]>) =>
    (await jobsFrom([{ job, title, place: '', ...listed }], 'Northwind')).jobs.map(
      ({ places, countries, regions, remote }) => ({ places, countries, regions, remote }),
    )[0];

  it('has work of every kind, in the board’s order', async () => {
    const titles = ['Software Engineer', 'Harbour Pilot', 'Night Cook'];
    const listed = titles.map((each, at) => ({ job: String(at), title: each, place: 'Ystad' }));
    expect((await jobsFrom(listed, 'Northwind')).jobs.map((one) => one.title)).toEqual(titles);
  });

  it('works out ten in a turn, of every board’s together, and lets the rest of a run go on', async () => {
    let turn = 0;
    const isOver = new AbortController();
    const counting = (async () => {
      while (!isOver.signal.aborted) {
        await new Promise(setImmediate);
        turn += 1;
      }
    })();
    /** The turn each job was first looked at in. */
    const turns = new Map<string, number>();
    const board = (name: string) =>
      Array.from({ length: 25 }, (_, at) => {
        const job = `${name} ${String(at)}`;
        return {
          ...{ job, place: '' },
          get title() {
            if (!turns.has(job)) turns.set(job, turn);
            return title;
          },
        };
      });
    const boards = [board('Northwind'), board('Harbour')];
    const read = await Promise.all(boards.map((listed) => jobsFrom(listed, 'Northwind')));
    isOver.abort();
    await counting;
    expect(read.map(({ jobs }) => jobs.map((one) => one.job))).toEqual(
      boards.map((listed) => listed.map((one) => one.job)),
    );
    const inEach = Object.values(Object.groupBy(turns.values(), String)).map((all) => all?.length);
    expect(inEach.toSorted()).toEqual([10, 10, 10, 10, 5, 5]);
  });

  it('goes on with the others where one can’t be worked out', async () => {
    const broken = {
      ...{ job, place: '' },
      get title(): string {
        throw new Error('No title.');
      },
    };
    const both = [
      jobsFrom([broken], 'Northwind'),
      jobsFrom([{ job, title, place: '' }], 'Harbour'),
    ];
    const [one, other] = await Promise.allSettled(both);
    expect([one?.status, other?.status]).toEqual(['rejected', 'fulfilled']);
  });

  it('keeps what the board says of it, and what its posting asks', async () => {
    const pay = { currency: 'SEK', min: 40_000, per: 'month' as const };
    expect(
      await jobsFrom(
        [
          {
            job,
            title,
            place: 'Ystad, Sweden',
            postedAt: NOW,
            workplace: 'hybrid',
            pay,
            posting: [
              {
                markup:
                  '<h2>Requirements</h2><p>5 years of Kotlin at Northwind, Ystad</p>' +
                  '<h2>Benefits</h2><p>Visa sponsorship and relocation support</p>',
              },
            ],
            revised: '2027-02-01',
          },
        ],
        'Northwind',
      ),
    ).toEqual({
      jobs: [
        {
          job,
          title,
          places: ['Ystad, Sweden'],
          countries: ['SE'],
          regions: [],
          remote: false,
          postedAt: NOW,
          workplace: 'hybrid',
          pay,
          visa: 'yes',
          relocation: true,
          asks: {
            // Never the company's own name, nor its place's.
            words: '48 kotlin',
            years: 5,
            languages: [],
          },
        },
      ],
      site: undefined,
    });
  });

  it('tells the company’s website, by the first twenty of its postings', async () => {
    const posted = (site: string) => ({
      ...{ job, title, place: '' },
      posting: [{ markup: `<p>We are at ${site}.</p>` }],
    });
    const [few, more] = [posted('northwind.example'), posted('northwindfreight.example')];
    const siteOf = async (...listed: Parameters<typeof jobsFrom>[0]) =>
      (await jobsFrom(listed, 'Northwind Freight')).site;
    expect(await siteOf(few)).toBe('https://northwind.example/');
    const nine = Array.from({ length: 9 }, () => few);
    const twelve = Array.from({ length: 12 }, () => more);
    expect(await siteOf(...nine, ...twelve)).toBe('https://northwindfreight.example/');
    expect(await siteOf(...nine, few, few, ...twelve)).toBe('https://northwind.example/');
  });

  it('says nothing of what it asks where the board gives no posting', async () => {
    const { jobs } = await jobsFrom([{ job, title, place: 'Ystad, Sweden' }], 'Northwind');
    expect(jobs[0]).not.toHaveProperty('asks');
  });

  it.each([
    ['a selector that is none', '<style><br/>tr th, tr td { color: red }</style>'],
    [
      'a selector that is none, twice',
      '<style><p>a {}</style><STYLE type="text/css"><p>a {}</STYLE >',
    ],
    ['a selector jsdom doesn’t know', '<style>button::-moz-focus-inner { border: 0 }</style>'],
    ['a border it can’t take apart', '<hr style="border:0.0;border-top:1.0px solid #d9d9d9">'],
    ['the same in single quotes', "<hr STYLE = 'border:0.0;border-top:1.0px solid #d9d9d9'>"],
  ])('is read where one of its styles is broken: %s', async (_, broken) => {
    const posting = [{ markup: `${broken}<p>5 years of Kotlin</p>` }];
    expect(() => readPosting(posting)).toThrow();
    const listed = [{ job: '1', title, place: 'Ystad, Sweden', posting }];
    const [first] = (await jobsFrom(listed, 'Northwind')).jobs;
    expect(first?.asks?.years).toBe(5);
  });

  it('is read by its styles where none is broken: they can hide some of it', async () => {
    const markup = '<p style="display: none">9 years of Java</p><p>5 years of Kotlin</p>';
    const listed = [{ job: '1', title, place: 'Ystad, Sweden', posting: [{ markup }] }];
    const [first] = (await jobsFrom(listed, 'Northwind')).jobs;
    expect(first?.asks?.years).toBe(5);
    expect(JSON.stringify(first?.asks)).not.toContain('java');
  });

  it('says nothing of what it asks where its posting can’t be read, and goes on', async () => {
    const asks = '<p>5 years of Kotlin</p>';
    // A style that nothing takes out, as the whole of it is escaped.
    const broken = `<style><p>a {}</style>${asks}`.replaceAll('<', '&lt;');
    const listed = [broken, asks].map((markup, index) => ({
      job: String(index),
      title,
      place: 'Ystad, Sweden',
      posting: [{ markup, escaped: true as const }],
    }));
    const [first, second] = (await jobsFrom(listed, 'Northwind')).jobs;
    expect(first).toMatchObject({ job: '0', places: ['Ystad, Sweden'] });
    expect(first).not.toHaveProperty('asks');
    expect(second?.asks?.years).toBe(5);
  });

  it('is where any of its places is', async () => {
    const places = ['Ystad, Sweden', 'Remote - Norway', 'Malmö, Sweden'];
    expect(await where({ place: 'Ystad', places })).toEqual({
      places,
      countries: ['SE', 'NO'],
      regions: [],
      remote: true,
    });
    // Each on its own, not as one address.
    expect(await where({ places: ['Paris', 'Texas'] })).toMatchObject({ countries: ['FR', 'US'] });
  });

  it('can be done from home where the board says so and the place doesn’t', async () => {
    expect(await where({ place: 'Ystad, Sweden', workplace: 'remote' })).toMatchObject({
      remote: true,
    });
    expect(await where({ place: 'Ystad, Sweden', workplace: 'hybrid' })).toMatchObject({
      remote: false,
    });
  });

  it('is where its offices are, and shown there, where its place says nowhere', async () => {
    const offices = ['Ystad, Sweden', 'Oslo, Norway'];
    expect(await where({ place: 'Hybrid', offices })).toEqual({
      places: offices,
      countries: ['SE', 'NO'],
      regions: [],
      remote: false,
    });
    // From home, it's done from those countries, and not at the offices.
    expect(await where({ place: 'Remote', offices })).toEqual({
      places: ['Remote'],
      countries: ['SE', 'NO'],
      regions: [],
      remote: true,
    });
  });

  it('is where its place says, whatever its offices are', async () => {
    const offices = ['Ystad, Sweden'];
    expect(await where({ place: 'Oslo, Norway', offices })).toMatchObject({ countries: ['NO'] });
    expect(await where({ place: 'Remote - EMEA', offices })).toMatchObject({
      countries: [],
      regions: ['emea'],
    });
  });

  it('is in the countries its list gives, whatever its words could be read as', async () => {
    // "BE" is Berlin's own code here, and Belgium's elsewhere.
    expect(await where({ place: 'Berlin, BE, Germany', countries: ['DE'] })).toEqual({
      places: ['Berlin, BE, Germany'],
      countries: ['DE'],
      regions: [],
      remote: false,
    });
  });

  it('keeps its employer’s words where nothing says where it is', async () => {
    expect(await where({ place: 'Hybrid' })).toMatchObject({ places: ['Hybrid'] });
    expect(await where({})).toMatchObject({ places: [] });
  });
});

describe('collect', () => {
  it('reads each employer’s board at its own address', async () => {
    const ask = answering({
      [at.northwind]: list({ jobs: [engineer('n', 'Ystad, Sweden')] }),
      [at.harbour]: list({
        jobs: [
          {
            id: 7,
            title: 'Software Engineer',
            company_name: 'Harbour Ferries',
            location: { name: 'Hybrid' },
            offices: [{ name: 'Oslo', location: 'Oslo, Norway' }],
          },
        ],
      }),
      [at.brightwater]: list([{ id: 'b', text: 'Software Engineer' }]),
    });
    const all = [NORTHWIND, HARBOUR, BRIGHTWATER];
    const { held: now, companies, sites, gone, failed } = await collect(all, new Map(), ask, NOW);

    expect([...now].map(([key, { readAt, jobs }]) => [key, readAt, jobs[0]?.countries])).toEqual([
      ['ashby:northwind', NOW, ['SE']],
      ['greenhouse:harbour', NOW, ['NO']],
      ['lever.eu:brightwater', NOW, []],
    ]);
    expect(all.map(keyOf)).toEqual([...now.keys()]);
    expect({ gone, failed: [...failed] }).toEqual({ gone: [], failed: [] });
    // The other two's lists don't say.
    expect([...companies]).toEqual([['greenhouse:harbour', 'Harbour Ferries']]);
    expect([...sites]).toEqual([]);
  });

  it('reads Recruitee’s employers, each at a host of its own', async () => {
    const offer = {
      slug: 'backend-developer-2',
      title: 'Backend Developer',
      company_name: 'Tidewater',
      locations: [{ city: 'Haarlem', country: 'Nederland', country_code: 'NL' }],
      requirements: '<p>Kotlin</p><p><a href="https://www.tidewater.example/">Us</a></p>',
    };
    const ask = answering({
      'https://tidewater.recruitee.com/api/offers/': list({ offers: [offer] }),
    });
    const now = await collect([{ board: 'recruitee', name: 'tidewater' }], new Map(), ask, NOW);
    expect(now.held.get('recruitee:tidewater')?.jobs).toMatchObject([
      {
        job: 'backend-developer-2',
        places: ['Haarlem, Netherlands'],
        countries: ['NL'],
        asks: { words: '48 kotlin' },
      },
    ]);
    expect([...now.companies]).toEqual([['recruitee:tidewater', 'Tidewater']]);
    expect([...now.sites]).toEqual([['recruitee:tidewater', 'https://www.tidewater.example/']]);
  });

  it('reads Teamtailor’s from the feed each has', async () => {
    const developer = item({
      title: 'Backend Developer',
      description: '&lt;h3&gt;You have&lt;/h3&gt;&lt;p&gt;Kotlin&lt;/p&gt;',
    });
    const ask = answering({
      'https://northwind-freight.teamtailor.com/jobs.rss?per_page=1000': list(
        feed([
          developer,
          item({ link: 'https://northwind-freight.teamtailor.com/jobs/7-skipper' }),
        ]),
      ),
    });
    const employer = { board: 'teamtailor', name: 'northwind-freight' } as const;
    const now = await collect([employer], new Map(), ask, NOW);
    expect(now.held.get('teamtailor:northwind-freight')?.jobs).toMatchObject([
      {
        job: '4417702',
        title: 'Backend Developer',
        places: ['Ystad, Sweden'],
        countries: ['SE'],
        asks: { words: '48 kotlin' },
      },
      { job: '7', title: 'Fleet Planner' },
    ]);
    expect([...now.companies]).toEqual([['teamtailor:northwind-freight', 'Northwind Freight']]);
  });

  describe('on Personio', () => {
    const KELPLINE = { board: 'personio', name: 'kelpline-ports' } as const;
    const KEY = 'personio:kelpline-ports';
    const inEnglish = 'https://kelpline-ports.jobs.personio.de/xml?language=en';
    const asWritten = 'https://kelpline-ports.jobs.personio.de/xml';
    const asksFor = (term: string): [string, string][] => [['Requirements', `<p>${term}</p>`]];
    const developer = { id: '7', name: 'Backend Developer' };
    const tester = { id: '8', name: 'QA Engineer' };
    const planner = position({ id: '9', parts: [] });

    it('reads the postings in English, and those with none as they’re written', async () => {
      const ask = answering({
        [inEnglish]: list(
          positions([
            position({ ...developer, parts: asksFor('Kotlin') }),
            position({ ...tester, parts: [] }),
            planner,
          ]),
        ),
        [asWritten]: list(
          positions([
            position({ ...developer, parts: asksFor('Python') }),
            position({ ...tester, parts: asksFor('Cypress') }),
          ]),
        ),
      });
      const { held } = await collect([KELPLINE], new Map(), ask, NOW);
      expect(held.get(KEY)?.jobs).toMatchObject([
        { job: '7', title: 'Backend Developer', asks: { words: '48 kotlin' } },
        { job: '8', title: 'QA Engineer', asks: { words: '48 cypress' } },
        // It has no posting in either.
        { job: '9', title: 'Fleet Planner (m/w/d)' },
      ]);
    });

    it('asks for them once where every job has one', async () => {
      const posted = position({ ...developer, parts: asksFor('Kotlin') });
      const ask = answering({ [inEnglish]: list(positions([posted])) });
      const { held } = await collect([KELPLINE], new Map(), ask, NOW);
      expect(held.get(KEY)?.jobs).toHaveLength(1);
      expect(ask.mock.calls).toEqual([[inEnglish]]);
    });

    it.each([
      ['doesn’t come', FAILED],
      ['is gone', { kind: 'gone' }],
      ['isn’t one', list('<html></html>')],
    ] satisfies [string, Answer][])(
      'keeps what it held where the list as written %s',
      async (_, second) => {
        const before = new Map([[KEY, { readAt: NOW - HOUR, jobs: [] }]]);
        const ask = answering({
          [inEnglish]: list(positions([position({ ...tester, parts: [] })])),
          [asWritten]: second,
        });
        const { held, gone, failed } = await collect([KELPLINE], before, ask, NOW);
        expect(held).toEqual(before);
        expect(gone).toEqual([]);
        expect([...failed]).toEqual([[KEY, 'no postings']]);
      },
    );
  });

  it('leaves an employer’s own name out of what its jobs ask, by what it’s known as', async () => {
    const posting = '<h2>Requirements</h2><p>Kotlin, Northwind, Pilotage, Tidewater</p>';
    const asked = async (employer: Parameters<typeof collect>[0][number], more: object = {}) => {
      const job = { ...engineer('n', ''), descriptionHtml: posting, content: posting, ...more };
      const address = employer.board === 'ashby' ? at.northwind : at.harbour;
      const ask = answering({ [address]: list({ jobs: [job] }) });
      const { held: now } = await collect([employer], new Map(), ask, NOW);
      return [...sharesOf([...now.values()][0]?.jobs[0]?.asks).keys()];
    };
    // As its list says, else as it was known, else by its name on the board.
    const greenhouse = { id: 7, location: null, company_name: 'Tidewater' };
    expect(await asked(HARBOUR, greenhouse)).toEqual(['kotlin', 'northwind', 'pilotage']);
    expect(await asked({ ...NORTHWIND, company: 'Pilotage' })).toEqual([
      'kotlin',
      'northwind',
      'tidewater',
    ]);
    expect(await asked({ board: 'ashby', name: 'northwind' })).toEqual([
      'kotlin',
      'pilotage',
      'tidewater',
    ]);
  });

  it('gives them in the order the employers came in, whichever board answers first', async () => {
    const waits = [30, 20, 10];
    const ask = vi.fn(async (address: string): Promise<Answer> => {
      await new Promise((done) => setTimeout(done, waits.shift()));
      return address === at.brightwater ? list([]) : list({ jobs: [] });
    });
    const all = [NORTHWIND, HARBOUR, BRIGHTWATER, { ...NORTHWIND, name: 'northwind-air' }];
    const now = await collect(all, new Map(), ask, NOW);
    expect([...now.held.keys()]).toEqual(all.map(keyOf));
  });

  it('has eight of each board’s employers in hand at once, and takes the next as one is done', async () => {
    const many = Array.from({ length: 20 }, (_, at) => ({ ...NORTHWIND, name: `n${String(at)}` }));
    const answers = new Map<string, () => void>();
    const ask: Ask = (address) =>
      new Promise((resolve) => {
        answers.set(address, () => {
          resolve(list({ jobs: [] }));
        });
      });
    const reading = collect([...many, HARBOUR], new Map(), ask, NOW);
    await vi.waitUntil(() => answers.size > 0);
    const names = () =>
      [...answers.keys()].map((address) => /\/(n\d+|harbour)\b/.exec(address)?.[1]);
    const first = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'harbour'];
    expect(names().toSorted()).toEqual(first.toSorted());
    [...answers.values()][2]?.();
    await vi.waitUntil(() => answers.size > first.length);
    expect(names().at(-1)).toBe('n8');
    expect(answers.size).toBe(first.length + 1);
    // Each answer lets the next be asked for.
    for (const answer of answers.values()) {
      answer();
      await new Promise(setImmediate);
    }
    expect((await reading).held.size).toBe(21);
  });

  it('keeps what a board held where it can’t be read, for three days', async () => {
    const recent = held(NOW - 72 * HOUR);
    const before = new Map([
      ['ashby:northwind', recent],
      ['greenhouse:harbour', held(NOW - 73 * HOUR)],
    ]);
    const ask = answering({
      [at.northwind]: FAILED,
      [at.harbour]: FAILED,
      [at.brightwater]: list({ error: 'later' }),
    });
    const now = await collect([NORTHWIND, HARBOUR, BRIGHTWATER], before, ask, NOW);

    expect([...now.held]).toEqual([['ashby:northwind', recent]]);
    expect([...now.failed]).toEqual([
      ['ashby:northwind', 'HTTP 503'],
      ['greenhouse:harbour', 'HTTP 503'],
      ['lever.eu:brightwater', 'a list in another shape'],
    ]);
  });

  it('drops an employer that’s gone, and one that lists nothing holds nothing', async () => {
    const before = new Map([
      ['ashby:northwind', held(NOW - HOUR)],
      ['greenhouse:harbour', held(NOW - HOUR)],
    ]);
    const ask = answering({ [at.harbour]: list({ jobs: [] }) });
    const now = await collect([NORTHWIND, HARBOUR], before, ask, NOW);

    expect([...now.held]).toEqual([['greenhouse:harbour', { readAt: NOW, jobs: [] }]]);
    expect(now.gone).toEqual(['ashby:northwind']);
    expect(now.failed.size).toBe(0);
  });

  it('keeps when each job was first read, as long as its board lists it', async () => {
    const ask = (...ids: string[]) =>
      answering({ [at.northwind]: list({ jobs: ids.map((id) => engineer(id, '')) }) });
    const found = ({ held: now }: { held: ReadonlyMap<string, Held> }) =>
      now.get('ashby:northwind')?.jobs.map(({ job, foundAt }) => [job, foundAt]);

    const first = await collect([NORTHWIND], new Map(), ask('1', '2'), NOW);
    expect(found(first)).toEqual([
      ['1', NOW],
      ['2', NOW],
    ]);
    const second = await collect([NORTHWIND], first.held, ask('2', '3'), NOW + HOUR);
    expect(found(second)).toEqual([
      ['2', NOW],
      ['3', NOW + HOUR],
    ]);
    // One that was there before this was kept isn't new, and nothing says when it came.
    const old = new Map([['ashby:northwind', held(NOW)]]);
    expect(found(await collect([NORTHWIND], old, ask('old'), NOW + HOUR))).toEqual([
      ['old', undefined],
    ]);
  });

  it('lets go of a list once it’s worked out, whatever is still to answer', async () => {
    let answerLast: () => void = () => undefined;
    const last = new Promise<void>((resolve) => {
      answerLast = resolve;
    });
    const many = Array.from({ length: 60 }, (_, at) => ({ ...NORTHWIND, name: `n${String(at)}` }));
    let answered = 0;
    const ask: Ask = async (address) => {
      if (address.includes('/n59?')) await last;
      answered += 1;
      const pilot = { id: '1', title: 'Harbour Pilot', descriptionPlain: megabytes(1) };
      return list({ jobs: [{ ...pilot, location: 'Ystad, Sweden' }] });
    };
    const before = memoryHeld();
    const reading = collect(many, new Map(), ask, NOW);
    await vi.waitUntil(() => answered === 59);
    await new Promise(setImmediate);
    // Of the fifty-nine it's been given.
    expect(memoryHeld() - before).toBeLessThan(20);
    answerLast();
    expect((await reading).held.size).toBe(60);
  });

  it('asks nothing of a board that has no such list, and reads the rest', async () => {
    const ask = answering({ [at.harbour]: list({ jobs: [] }) });
    // Ashby has no EU instance.
    const now = await collect([{ ...NORTHWIND, eu: true }, HARBOUR], new Map(), ask, NOW);

    expect(ask.mock.calls).toEqual([[at.harbour]]);
    expect([...now.failed]).toEqual([['ashby.eu:northwind', 'no list to ask for']]);
    expect([...now.held.keys()]).toEqual(['greenhouse:harbour']);
  });
});
