import { describe, expect, it } from 'vitest';
import { EVERY_20_MINUTES } from './source';
import { postedJob, WHO_IS_HIRING } from './who-is-hiring';

/*
 * Made-up posts, in the shape Algolia's API for Hacker News gave on 2026-12-02, with when each was
 * posted as it gave it on 2026-12-10.
 */

const ALGOLIA = 'https://hn.algolia.com/api/v1';
const THREADS = `${ALGOLIA}/search_by_date?tags=story,author_whoishiring&hitsPerPage=10`;

/** A stand-in for the network: an answer an address, 404 for any other, and what was asked. */
function network(answers: Record<string, unknown>) {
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

describe('a post in the thread, read as who’s hiring for what and where', () => {
  it('reads the first line, the job and the place in either order', () => {
    expect(
      postedJob(
        'Northwind Freight | Senior Fleet Planner | Ystad, Sweden | ONSITE | https:&#x2F;&#x2F;northwind.example&#x2F;jobs<p>We move ferries.',
      ),
    ).toEqual({
      company: 'Northwind Freight',
      title: 'Senior Fleet Planner',
      place: 'Ystad, Sweden',
      workplace: 'onsite',
    });
    expect(
      postedJob('Pike &amp; Harrow (YC W24) | Remote (EU) | Founding Engineer, Deck Hand | $120k'),
    ).toEqual({
      company: 'Pike & Harrow',
      title: 'Founding Engineer, Deck Hand',
      place: 'Remote (EU)',
      workplace: 'remote',
    });
    expect(postedJob('Tidewater | Norway | Operations Lead | Full-time')).toEqual({
      company: 'Tidewater',
      title: 'Operations Lead',
      place: 'Norway',
    });
    // A town alone, or a stack, isn't taken for a place.
    expect(postedJob('Tidewater | Operations Lead | Bergen | Kelpscript')).toMatchObject({
      title: 'Operations Lead',
      place: '',
    });
  });

  it('says open roles where it names no job, and is nothing for a post not in the thread’s form', () => {
    expect(postedJob('Harbourline | Oslo, Norway | VISA')).toEqual({
      company: 'Harbourline',
      title: 'Open roles',
      place: 'Oslo, Norway',
    });
    expect(postedJob('We are hiring people to run ferries.<p>Write to us.')).toBeUndefined();
    // An entity past the last character there is is left as written.
    expect(postedJob('Northwind &#x110000; &#1114112; | Deck Hand | Remote')).toEqual({
      company: 'Northwind &#x110000; &#1114112;',
      title: 'Deck Hand',
      place: 'Remote',
      workplace: 'remote',
    });
    expect(postedJob('')).toBeUndefined();
  });
});

describe('how a post says it’s worked', () => {
  it('reads it from the first line, remote first where it says more than one', () => {
    const working = (line: string) => postedJob(line)?.workplace;
    expect(working('Northwind | Fleet Planner | Ystad, Sweden | ONSITE or REMOTE')).toBe('remote');
    expect(working('Northwind | Fleet Planner | London | Hybrid, 3 days in office')).toBe('hybrid');
    expect(working('Northwind | Fleet Planner | Oslo | In-office')).toBe('onsite');
    // "No remote" isn't remote, and the job's own title isn't how it's worked.
    expect(working('Northwind | Fleet Planner | Oslo | Onsite (no remote)')).toBe('onsite');
    expect(working('Northwind | Fleet Planner | Oslo | Remote: No, onsite')).toBe('onsite');
    expect(working('Northwind | Fleet Planner | Oslo | REMOTE? no | In-person')).toBe('onsite');
    expect(working('Northwind | Fleet Planner | Oslo | Hybrid: n/a | Remote')).toBe('remote');
    expect(working('Northwind | Fleet Planner | NYC, USA | In person')).toBe('onsite');
    expect(working('Northwind | Remote Sensing Engineer | Tromsø, Norway')).toBeUndefined();
    expect(working('Northwind | Fleet Planner | Ystad, Sweden')).toBeUndefined();
  });
});

describe('the newest “Who is hiring?” thread, as a source of the feed', () => {
  it('gives each post at the top of the newest thread as a job, linked to the post', async () => {
    const { send, asked } = network({
      [THREADS]: {
        hits: [
          { objectID: '46000002', title: 'Ask HN: Who wants to be hired? (December 2026)' },
          { objectID: '46000001', title: 'Ask HN: Who is hiring? (December 2026)' },
          { objectID: '45000001', title: 'Ask HN: Who is hiring? (November 2026)' },
        ],
      },
      [`${ALGOLIA}/items/46000001`]: {
        id: 46000001,
        children: [
          {
            id: 46000101,
            author: 'northwind',
            text: 'Northwind Freight | Fleet Planner | Ystad, Sweden<p>Ferries.',
            created_at: '2026-12-01T16:02:00.000Z',
            created_at_i: Date.UTC(2026, 11, 1, 16, 2) / 1000,
            children: [{ id: 46000201, text: 'Is this still open?' }],
          },
          // Taken down: no words.
          { id: 46000102, author: null, text: null, children: [] },
          { id: 46000103, author: 'someone', text: 'Not a post in its form.', children: [] },
        ],
      },
    });

    expect(WHO_IS_HIRING.terms).toEqual({
      name: 'Hacker News',
      linksBack: false,
      fetchEvery: EVERY_20_MINUTES,
      key: 'none',
      links: 'listing',
    });
    expect(await WHO_IS_HIRING.jobs(send)).toEqual([
      {
        source: 'hn-who-is-hiring',
        sourceId: '46000101',
        company: 'Northwind Freight',
        title: 'Fleet Planner',
        place: 'Ystad, Sweden',
        listing: 'https://news.ycombinator.com/item?id=46000101',
        postedAt: Date.UTC(2026, 11, 1, 16, 2),
        // The post is its posting, its first line and all.
        posting: [{ markup: 'Northwind Freight | Fleet Planner | Ystad, Sweden<p>Ferries.' }],
      },
    ]);
    expect(asked).toEqual([THREADS, `${ALGOLIA}/items/46000001`]);
  });

  it('gives nothing where there’s no thread, or no answer', async () => {
    expect(await WHO_IS_HIRING.jobs(network({ [THREADS]: { hits: [] } }).send)).toEqual([]);
    expect(await WHO_IS_HIRING.jobs(network({}).send)).toEqual([]);
  });
});
