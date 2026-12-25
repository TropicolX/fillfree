import { describe, expect, it } from 'vitest';
import { Job } from './job';
import { pageSearchWords, recognisedPage } from './person-page';

/* Made-up jobs, and an employer's board that answers as Lever's public list does. */

const JOB = '3f2a9c1e-5b7d-4e8a-9c0b-1d2e3f4a5b6c';
const POSTING = `https://jobs.lever.co/northwind-careers/${JOB}`;
const LIST = 'https://api.lever.co/v0/postings/northwind-careers?mode=json';

const job = (more: Partial<Job> = {}): Job =>
  Job.parse({
    id: 'job-1',
    createdAt: 1,
    updatedAt: 1,
    source: 'remote-harbour',
    sourceId: 'rh-90412',
    title: 'Fleet Planner',
    company: 'Northwind Freight',
    place: 'Ystad, Sweden',
    listing: 'https://remote-harbour.example/jobs/rh-90412',
    application: { state: 'missing', at: 1 },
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

const listed = (title: string) => [
  { id: JOB, text: title, categories: { location: 'Ystad, Sweden' } },
];
const at = () => 5_000;

describe('the words of a search for a job’s page', () => {
  it('are its title and company as phrases, on the boards fillfree fills forms on', () => {
    expect(pageSearchWords({ title: 'Fleet "Lead" Planner', company: 'Northwind Freight' })).toBe(
      '"Fleet Lead Planner" "Northwind Freight" (site:job-boards.greenhouse.io OR ' +
        'site:boards.greenhouse.io OR site:job-boards.eu.greenhouse.io OR ' +
        'site:boards.eu.greenhouse.io OR site:jobs.lever.co OR site:jobs.eu.lever.co OR ' +
        'site:jobs.ashbyhq.com OR site:apply.workable.com OR site:myworkdayjobs.com)',
    );
    expect(pageSearchWords({ title: 'Fleet Planner', company: ' ' })).toMatch(
      /^"Fleet Planner" \(site:/,
    );
  });
});

describe('a page the person opened, recognised as a missing job’s', () => {
  it('is the job’s page once its board lists the job under the job’s title, given by the person', async () => {
    const { send } = boards({ [LIST]: listed('Fleet Planner (Remote)') });
    const found = job({ id: 'job-2', application: { state: 'unknown' } });

    expect(await recognisedPage(POSTING, [job(), found], send, at)).toEqual([
      {
        id: 'job-1',
        application: {
          state: 'found',
          posting: { board: 'lever', company: 'northwind-careers', job: JOB, applying: false },
          address: `${POSTING}/apply`,
          from: 'person',
          at: 5_000,
        },
      },
    ]);
  });

  it('isn’t a job of another title, or of a company the board isn’t named for', async () => {
    const { send } = boards({ [LIST]: listed('Senior Fleet Planner') });

    expect(await recognisedPage(POSTING, [job()], send, at)).toEqual([]);
    expect(
      await recognisedPage(
        POSTING,
        [job({ title: 'Senior Fleet Planner', company: 'Northbay Shipping' })],
        send,
        at,
      ),
    ).toEqual([]);
  });

  it('asks no board for a page that isn’t a posting, or with no job missing its page', async () => {
    const { send, asked } = boards({ [LIST]: listed('Fleet Planner') });

    expect(await recognisedPage('https://northwind.example/careers', [job()], send, at)).toEqual(
      [],
    );
    expect(
      await recognisedPage(POSTING, [job({ application: { state: 'unknown' } })], send, at),
    ).toEqual([]);
    expect(asked).toEqual([]);
  });
});
