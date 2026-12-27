import { describe, expect, it } from 'vitest';
import { postingAt } from '../boards/posting';
import { applicationFor, BoardsUnreachable, opensItsForm, whereToApply } from './employer-page';
import { Application, Job, type Listing } from './job';

/* Made-up listings, and employers' boards that answer as the real ones do. */

const JOB = '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c';
const listing = (more: Partial<Listing> = {}): Listing => ({
  source: 'remote-harbour',
  sourceId: 'rh-90412',
  title: 'Fleet Planner',
  company: 'Brightwater',
  place: 'Ystad, Sweden',
  listing: 'https://remote-harbour.example/jobs/rh-90412',
  ...more,
});

/** A stand-in for the network: an answer an address, 404 for any other, and what was asked. */
function boards(answers: Record<string, unknown> = {}) {
  const asked: string[] = [];
  const send: typeof fetch = (input) => {
    const address =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    asked.push(address);
    const answer = answers[address];
    return Promise.resolve(
      answer === undefined
        ? new Response('Not Found', { status: 404 })
        : new Response(JSON.stringify(answer)),
    );
  };
  return { send, asked };
}
const LEVER = 'https://api.lever.co/v0/postings/brightwater?mode=json';
const at = () => 5_000;

describe('where a job is applied to', () => {
  it('is the listing itself when the listing is on the employer’s own board, with nothing looked up', async () => {
    const { send, asked } = boards();

    expect(
      await applicationFor(
        listing({ listing: `https://jobs.lever.co/brightwater/${JOB}` }),
        send,
        at,
      ),
    ).toEqual({
      state: 'found',
      posting: { board: 'lever', company: 'brightwater', job: JOB, applying: false },
      address: `https://jobs.lever.co/brightwater/${JOB}/apply`,
      from: 'listing',
      at: 5_000,
    });
    // Workday's form can't be made from its parts: the job's own page is where it starts.
    const workday =
      'https://harbourline.wd5.myworkdayjobs.com/Careers/job/Ystad/Fleet-Planner_R-00412';
    expect(await applicationFor(listing({ listing: workday }), send, at)).toMatchObject({
      state: 'found',
      address: workday,
      from: 'listing',
    });
    const recruitee = 'https://brightwater.recruitee.com/o/fleet-planner';
    expect(await applicationFor(listing({ listing: recruitee }), send, at)).toMatchObject({
      state: 'found',
      posting: { board: 'recruitee', company: 'brightwater', job: 'fleet-planner' },
      address: `${recruitee}/c/new`,
    });
    const teamtailor = 'https://brightwater.teamtailor.com/jobs/4417702';
    expect(await applicationFor(listing({ listing: teamtailor }), send, at)).toMatchObject({
      state: 'found',
      posting: { board: 'teamtailor', company: 'brightwater', job: '4417702' },
      address: `${teamtailor}/applications/new`,
    });
    const personio = 'https://brightwater.jobs.personio.com/job/2904417';
    expect(await applicationFor(listing({ listing: personio }), send, at)).toMatchObject({
      state: 'found',
      posting: { board: 'personio', company: 'brightwater', job: '2904417' },
      address: 'https://brightwater.jobs.personio.de/job/2904417/apply',
    });
    expect(asked).toEqual([]);
  });

  it('is the employer’s posting when its board holds the listing’s job', async () => {
    const { send } = boards({
      [LEVER]: [{ id: JOB, text: 'Fleet Planner', categories: { location: 'Ystad, Sweden' } }],
    });

    expect(await applicationFor(listing(), send, at)).toEqual({
      state: 'found',
      posting: { board: 'lever', company: 'brightwater', job: JOB, applying: false },
      address: `https://jobs.lever.co/brightwater/${JOB}/apply`,
      from: 'lookup',
      at: 5_000,
    });
  });

  it('is several to choose from when the employer lists the job in more than one place', async () => {
    const { send } = boards({
      [LEVER]: [
        { id: 'a1', text: 'Fleet Planner', categories: { location: 'Malmö, Sweden' } },
        { id: 'a2', text: 'Fleet Planner', categories: { location: 'Harbourtown, Ireland' } },
      ],
    });

    expect(await applicationFor(listing({ place: 'Remote' }), send, at)).toEqual({
      state: 'several',
      choices: [
        {
          posting: { board: 'lever', company: 'brightwater', job: 'a1', applying: false },
          title: 'Fleet Planner',
          place: 'Malmö, Sweden',
        },
        {
          posting: { board: 'lever', company: 'brightwater', job: 'a2', applying: false },
          title: 'Fleet Planner',
          place: 'Harbourtown, Ireland',
        },
      ],
      at: 5_000,
    });
  });

  it('is missing when no board has it, and never the listing’s own address on another site', async () => {
    const { send } = boards();

    expect(await applicationFor(listing(), send, at)).toEqual({ state: 'missing', at: 5_000 });
    // An employer's front page on a board names no job: the job is still looked for.
    expect(
      await applicationFor(listing({ listing: 'https://jobs.lever.co/brightwater' }), send, at),
    ).toEqual({ state: 'missing', at: 5_000 });
  });

  it('gives only what a job can keep, however much a big employer’s board holds', async () => {
    // Sixty postings of one title, each with more words for its place than a job keeps.
    const long = 'Harbourtown, '.repeat(40);
    const { send } = boards({
      [LEVER]: Array.from({ length: 60 }, (_, index) => ({
        id: `a${String(index)}`,
        text: 'Fleet Planner',
        categories: { location: `${long}${String(index)}` },
      })),
    });

    const found = await applicationFor(listing({ place: 'Remote' }), send, at);

    expect(Application.safeParse(found).success).toBe(true);
    expect(found.state === 'several' && found.choices).toHaveLength(50);
    expect(found.state === 'several' && found.choices[0]).toMatchObject({
      posting: { job: 'a0' },
      place: long.slice(0, 300),
    });
  });

  it('only ever gives an address on an employer’s board', async () => {
    const { send } = boards({
      [LEVER]: [{ id: JOB, text: 'Fleet Planner', categories: { location: 'Ystad, Sweden' } }],
    });

    for (const each of [
      listing(),
      listing({ listing: `https://jobs.ashbyhq.com/brightwater/${JOB}` }),
    ]) {
      const found = await applicationFor(each, send, at);
      expect(found.state === 'found' && postingAt(found.address)).toMatchObject({ applying: true });
    }
  });
});

describe('a job looked up where no board can be reached', () => {
  it('keeps nothing, as no board said anything, where a board that says “not found” has', async () => {
    const offline: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    const listing = {
      source: 'remote-ok',
      sourceId: '1',
      title: 'Fleet Planner',
      company: 'Northwind Freight',
      listing: 'https://remoteok.com/remote-jobs/1',
    };

    await expect(applicationFor(listing, offline)).rejects.toBeInstanceOf(BoardsUnreachable);
    const nowhere: typeof fetch = () => Promise.resolve(new Response('Not Found', { status: 404 }));
    expect(await applicationFor(listing, nowhere, () => 5)).toEqual({ state: 'missing', at: 5 });
    // A name that leaves nothing to guess asks nothing: it's missing, not unreachable.
    for (const company of ['Inc', '株式会社テスト', 'X']) {
      expect(await applicationFor({ ...listing, company }, offline, () => 5)).toEqual({
        state: 'missing',
        at: 5,
      });
    }
  });
});

const job = (more: Partial<Job>) =>
  Job.parse({
    id: 'j1',
    createdAt: 1,
    updatedAt: 1,
    source: 'remote-ok',
    sourceId: '1',
    title: 'Fleet Planner',
    company: 'Northwind Freight',
    listing: 'https://remoteok.com/remote-jobs/1',
    ...more,
  });

describe('where a job is applied to, without looking anything up', () => {
  it('is the employer’s page found for it, or the form on the employer’s own board it’s listed on', () => {
    expect(
      whereToApply(
        job({
          application: {
            state: 'found',
            posting: { board: 'ashby', company: 'northwind', job: 'a1', applying: true },
            address: 'https://jobs.ashbyhq.com/northwind/a1/application',
            from: 'lookup',
            at: 1,
          },
        }),
      ),
    ).toBe('https://jobs.ashbyhq.com/northwind/a1/application');
    // Kept while the posting's address was the one gone to.
    expect(
      whereToApply(
        job({
          application: {
            state: 'found',
            posting: { board: 'greenhouse', company: 'northwind', job: '7', applying: true },
            address: 'https://job-boards.greenhouse.io/northwind/jobs/7',
            from: 'lookup',
            at: 1,
          },
        }),
      ),
    ).toBe('https://job-boards.greenhouse.io/embed/job_app?for=northwind&token=7');
    // No form's address can be made for Workday, so it's the page that was found.
    const workday = 'https://northwind.wd3.myworkdayjobs.com/careers/job/Ystad/Fleet-Planner_R-7';
    expect(
      whereToApply(
        job({
          application: {
            state: 'found',
            posting: {
              board: 'workday',
              company: 'northwind',
              job: 'Fleet-Planner_R-7',
              applying: false,
            },
            address: workday,
            from: 'listing',
            at: 1,
          },
        }),
      ),
    ).toBe(workday);
    expect(whereToApply(job({ listing: 'https://jobs.lever.co/northwind/b2' }))).toBe(
      'https://jobs.lever.co/northwind/b2/apply',
    );
  });

  it('is nothing for a board’s listing whose employer’s page isn’t found yet', () => {
    expect(whereToApply(job({}))).toBeUndefined();
    expect(whereToApply(job({ application: { state: 'missing', at: 1 } }))).toBeUndefined();
  });

  it('is by the New Grad list’s link, wherever else the job was found', () => {
    const goesOn = 'https://go.vansh.nyc/4k2';
    const onTheList = listing({ source: 'new-grad', sourceId: '4k2', listing: goesOn });
    expect(whereToApply(job(onTheList))).toBe(goesOn);
    expect(whereToApply(job({ alsoOn: [onTheList] }))).toBe(goesOn);
    expect(
      whereToApply(job({ alsoOn: [onTheList], application: { state: 'missing', at: 1 } })),
    ).toBe(goesOn);
    // The employer's own board comes first, and a board that asks for its own link keeps it.
    expect(
      whereToApply(job({ listing: 'https://jobs.lever.co/northwind/b2', alsoOn: [onTheList] })),
    ).toBe('https://jobs.lever.co/northwind/b2/apply');
    expect(whereToApply(job({ source: 'himalayas', alsoOn: [onTheList] }))).toBeUndefined();
  });

  it('is its page on its employer’s own site, before the New Grad list’s link to it', () => {
    const page = 'https://careers.northwind.example/jobs/1';
    const onItsSite = listing({ source: 'careers', sourceId: '1', listing: page });
    const onTheList = listing({ source: 'new-grad', listing: 'https://go.vansh.nyc/4k2' });
    expect(whereToApply(job(onItsSite))).toBe(page);
    expect(whereToApply(job({ alsoOn: [onTheList, onItsSite] }))).toBe(page);
    expect(
      whereToApply(job({ listing: 'https://jobs.lever.co/northwind/b2', alsoOn: [onItsSite] })),
    ).toBe('https://jobs.lever.co/northwind/b2/apply');
    expect(whereToApply(job({ source: 'himalayas', alsoOn: [onItsSite] }))).toBeUndefined();
  });
});

describe('whether where a job’s applied to is its form', () => {
  const lever = 'https://jobs.lever.co/northwind/b2';
  it.each([
    ['on its employer’s board', { listing: lever }, true],
    ['on its employer’s own site', { source: 'careers', listing: 'https://a.example/1' }, false],
    ['by a link that goes on to one', { listing: 'https://go.vansh.nyc/4k2' }, false],
    ['where that isn’t known', {}, false],
  ])('is known for one %s: %o', (_, over, known) => {
    expect(opensItsForm(job(over))).toBe(known);
  });

  it('is, on its employer’s board, for one on its own site too', () => {
    const alsoOn = [listing({ source: 'careers', listing: 'https://a.example/1' })];
    expect(opensItsForm(job({ listing: lever, alsoOn }))).toBe(true);
  });
});
