import { describe, expect, it } from 'vitest';
import { positions } from '../boards/personio.fixture';
import { feed, feedAnswer } from '../boards/teamtailor.fixture';
import { employerAt } from './add-employer';

/* Employers added from made-up jobs pages, over a stand-in for the boards. */

/** Boards that answer these addresses, Lever's with this many jobs, and 404 for any other. */
function boards(answering: string[], jobs = 0) {
  const lever = Array.from({ length: jobs }, (_, at) => ({
    id: `job-${String(at)}`,
    text: 'Harbour Pilot',
    categories: { location: 'Oslo, Norway' },
  }));
  const held = (address: string) => {
    if (address.includes('teamtailor')) return feedAnswer(feed([]));
    if (address.includes('personio')) return feedAnswer(positions([]));
    return new Response(
      JSON.stringify(address.includes('lever') ? lever : { jobs: [], offers: [] }),
    );
  };
  const send: typeof fetch = (input) => {
    const address =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return Promise.resolve(
      answering.includes(address) ? held(address) : new Response('Not Found', { status: 404 }),
    );
  };
  return send;
}

describe('an employer added from its jobs page', () => {
  it('is the board and the employer the address names, its name as words, where the board answers', async () => {
    const send = boards([
      'https://api.lever.co/v0/postings/northwind-freight?mode=json',
      'https://boards-api.greenhouse.io/v1/boards/pike-and-harrow/jobs',
      'https://api.eu.lever.co/v0/postings/tidewater?mode=json',
      'https://apply.workable.com/api/v1/widget/accounts/kelpline?details=true',
      'https://pellworm-tides.recruitee.com/api/offers/',
      'https://kelpline.teamtailor.com/jobs.rss?per_page=1000',
      'https://kelpline-ports.jobs.personio.de/xml?language=en',
    ]);

    expect(await employerAt('jobs.lever.co/northwind-freight', send)).toEqual({
      is: 'employer',
      employer: { board: 'lever', name: 'northwind-freight', company: 'Northwind Freight' },
      open: 0,
    });
    // One of its jobs' pages names it too.
    expect(
      await employerAt('https://job-boards.greenhouse.io/pike-and-harrow/jobs/4417702', send),
    ).toMatchObject({ employer: { board: 'greenhouse', name: 'pike-and-harrow' } });
    expect(await employerAt(' https://jobs.eu.lever.co/tidewater ', send)).toMatchObject({
      employer: { board: 'lever', name: 'tidewater', eu: true },
    });
    expect(await employerAt('job-boards.eu.greenhouse.io/pike-and-harrow', send)).toMatchObject({
      employer: { board: 'greenhouse', name: 'pike-and-harrow', eu: true },
    });
    expect(await employerAt('https://apply.workable.com/kelpline/', send)).toMatchObject({
      employer: { board: 'workable', name: 'kelpline', company: 'Kelpline' },
    });
    expect(await employerAt('pellworm-tides.recruitee.com', send)).toEqual({
      is: 'employer',
      employer: { board: 'recruitee', name: 'pellworm-tides', company: 'Pellworm Tides' },
      open: 0,
    });
    expect(await employerAt('kelpline.teamtailor.com/jobs/4417702-skipper', send)).toEqual({
      is: 'employer',
      employer: { board: 'teamtailor', name: 'kelpline', company: 'Kelpline' },
      open: 0,
    });
    expect(await employerAt('kelpline-ports.jobs.personio.com', send)).toEqual({
      is: 'employer',
      employer: { board: 'personio', name: 'kelpline-ports', company: 'Kelpline Ports' },
      open: 0,
    });
  });

  it('can have a name with a space on its board, as some do on Ashby', async () => {
    const send = boards([
      'https://api.ashbyhq.com/posting-api/job-board/northwind%20freight?includeCompensation=true',
    ]);

    expect(await employerAt('https://jobs.ashbyhq.com/northwind%20freight', send)).toEqual({
      is: 'employer',
      employer: { board: 'ashby', name: 'northwind freight', company: 'Northwind Freight' },
      open: 0,
    });
  });

  it('comes with how many jobs its board lists', async () => {
    const send = boards(['https://api.lever.co/v0/postings/northwind-freight?mode=json'], 14);

    expect(await employerAt('jobs.lever.co/northwind-freight', send)).toMatchObject({ open: 14 });
  });

  it('is nothing from an address that isn’t a jobs page fillfree reads, or a board that doesn’t answer', async () => {
    const send = boards([]);

    expect(await employerAt('https://northwind.example/careers', send)).toEqual({
      is: 'not-a-board',
    });
    expect(await employerAt('https://northwind.wd3.myworkdayjobs.com/en-US/careers', send)).toEqual(
      { is: 'not-a-board' },
    );
    expect(await employerAt('not an address at all', send)).toEqual({ is: 'not-a-board' });
    expect(await employerAt('https://jobs.ashbyhq.com/%20', send)).toEqual({ is: 'not-a-board' });
    expect(await employerAt('https://jobs.ashbyhq.com/nobody-here', send)).toEqual({
      is: 'no-answer',
    });
  });
});
