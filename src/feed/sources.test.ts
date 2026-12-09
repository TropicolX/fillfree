import { describe, expect, it } from 'vitest';
import { postingAt } from '../boards/posting';
import { employerBoard } from './employer-board';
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
        : new Response(JSON.stringify(answer)),
    );
  };
  return { send, asked };
}

const NORTHWIND = { name: 'northwind-freight', company: 'Northwind Freight' };

/**
 * Each board's public list of an employer's jobs, as its API gave one on 2026-12-01: where it's
 * asked, and one made-up job and one it can't show (no title, or taken off its list).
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
        },
        { id: 4417703, title: ' ', location: { name: 'Ystad' } },
      ],
      meta: { total: 2 },
    },
    page: 'https://job-boards.greenhouse.io/northwind-freight/jobs/4417702',
    job: '4417702',
  },
  lever: {
    at: 'https://api.lever.co/v0/postings/northwind-freight?mode=json',
    answer: [
      {
        id: '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
        text: 'Fleet Planner',
        categories: { location: 'Ystad, Sweden', team: 'Routes', commitment: 'Full-time' },
        hostedUrl: 'https://jobs.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
      },
      { id: '9a8b7c6d-0000-4000-8000-000000000001', text: '', categories: {} },
    ],
    page: 'https://jobs.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
    job: '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
  },
  ashby: {
    at: 'https://api.ashbyhq.com/posting-api/job-board/northwind-freight',
    answer: {
      apiVersion: '1',
      jobs: [
        {
          id: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
          title: 'Fleet Planner',
          location: 'Ystad, Sweden',
          isListed: true,
          jobUrl: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
        },
        { id: '7c1d2e3f-0000-4c6d-8e9f-000000000002', title: 'Deck Hand', isListed: false },
      ],
    },
    page: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
    job: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
  },
  workable: {
    at: 'https://apply.workable.com/api/v1/widget/accounts/northwind-freight',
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
        },
        { shortcode: 'F6G7H8I9J0', title: '' },
      ],
    },
    page: 'https://apply.workable.com/northwind-freight/j/A1B2C3D4E5/',
    job: 'A1B2C3D4E5',
  },
} as const;

describe('an employer’s own board, as a source of the feed', () => {
  for (const [board, { at, answer, page, job }] of Object.entries(BOARDS)) {
    const feedBoard = board as keyof typeof BOARDS;

    it(`gives an employer’s ${board} jobs, each linked to its own page there, and asks with no cookies`, async () => {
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
        },
      ]);
      // The page is the employer's own posting, as fillfree reads a board's addresses.
      expect(postingAt(page)).toMatchObject({ board, company: 'northwind-freight', job });
      expect(asked).toEqual([{ address: at, credentials: 'omit' }]);
    });
  }

  it('names each board as the feed shows it', () => {
    expect(
      (['greenhouse', 'lever', 'ashby', 'workable'] as const).map(
        (board) => employerBoard({ board, ...NORTHWIND }).terms.name,
      ),
    ).toEqual(['Greenhouse', 'Lever', 'Ashby', 'Workable']);
  });

  it('asks Lever’s EU instance for an employer there, and links to its pages there', async () => {
    const eu = 'https://api.eu.lever.co/v0/postings/northwind-freight?mode=json';
    const { send } = network({ [eu]: BOARDS.lever.answer });

    const [only] = await employerBoard({ board: 'lever', ...NORTHWIND, eu: true }).jobs(send);

    expect(only?.listing).toBe(
      'https://jobs.eu.lever.co/northwind-freight/3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c',
    );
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
      },
    ]);
  });

  it('gives nothing where it doesn’t answer', async () => {
    expect(await REMOTE_OK.jobs(network().send)).toEqual([]);
  });
});
