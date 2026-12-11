import { describe, expect, it } from 'vitest';
import { HACKER_NEWS_JOBS, hiringIn } from './hacker-news';
import { EVERY_20_MINUTES } from './source';

/* Made-up job stories, in the shape Hacker News' official API gave on 2026-12-02. */

const API = 'https://hacker-news.firebaseio.com/v0';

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

const story = (id: number, title: string, more: object = {}) => ({
  [`${API}/item/${String(id)}.json`]: {
    by: 'northwind',
    id,
    score: 1,
    time: 1796170000,
    title,
    type: 'job',
    ...more,
  },
});

describe('a job story’s title, read as who’s hiring for what', () => {
  it('names the company, the job and where it is, as such titles say them', () => {
    expect(hiringIn('Northwind Freight (YC S21) Is Hiring a Fleet Planner (Sweden)')).toEqual({
      company: 'Northwind Freight',
      title: 'Fleet Planner',
      place: 'Sweden',
    });
    expect(hiringIn('Northwind Freight Is Hiring a Deck Hand (Bergen, in-person)')).toMatchObject({
      title: 'Deck Hand',
      place: 'Bergen, in-person',
    });
    expect(hiringIn('Northwind Freight Is Hiring a Deck Hand (Oregon)')).toMatchObject({
      place: 'Oregon',
    });
    expect(hiringIn('Pike & Harrow (YC W24) is hiring founding engineers')).toEqual({
      company: 'Pike & Harrow',
      title: 'founding engineers',
      place: '',
    });
    expect(hiringIn('Harbourline is hiring an Operations Lead (Remote)')).toEqual({
      company: 'Harbourline',
      title: 'Operations Lead',
      place: 'Remote',
    });
  });

  it('keeps brackets that don’t say where in the title: a stack, a stage, or a town alone', () => {
    expect(hiringIn('Kelpline (YC W23) is hiring a founding engineer (TypeScript)')).toEqual({
      company: 'Kelpline',
      title: 'founding engineer (TypeScript)',
      place: '',
    });
    expect(hiringIn('Kelpline Is Hiring Engineers (Series A)')).toMatchObject({
      title: 'Engineers (Series A)',
      place: '',
    });
    expect(hiringIn('Kelpline Is Hiring a Deck Hand (Ystad)')).toMatchObject({
      title: 'Deck Hand (Ystad)',
      place: '',
    });
    // A list is a place only where something in it says where.
    expect(hiringIn('Kelpline (YC W23) Is Hiring Engineers (Kelpscript/Driftkit)')).toMatchObject({
      title: 'Engineers (Kelpscript/Driftkit)',
      place: '',
    });
    expect(hiringIn('Kelpline Is Hiring a Senior/Staff Engineer (Brine, Tidewasm)')).toMatchObject({
      title: 'Senior/Staff Engineer (Brine, Tidewasm)',
      place: '',
    });
    expect(hiringIn('Kelpline Is Hiring a Deck Hand (Remote, US)')).toMatchObject({
      title: 'Deck Hand',
      place: 'Remote, US',
    });
  });

  it('is the title whole, with no company, where it doesn’t say who’s hiring; and open roles where it says nothing more', () => {
    expect(hiringIn('Work on ferry routes with us')).toEqual({
      company: '',
      title: 'Work on ferry routes with us',
      place: '',
    });
    expect(hiringIn('Tidewater (YC S19) Is Hiring')).toEqual({
      company: 'Tidewater',
      title: 'Open roles',
      place: '',
    });
  });
});

describe('Hacker News’ job stories, as a source of the feed', () => {
  it('gives the newest stories, each linked where it links, or to itself, and when it was posted', async () => {
    const { send, asked } = network({
      [`${API}/jobstories.json`]: [41002, 41001, 41000],
      ...story(41002, 'Northwind Freight (YC S21) Is Hiring a Fleet Planner (Sweden)', {
        url: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
      }),
      ...story(41001, 'Tidewater (YC S19) Is Hiring', { text: 'Write to us.' }),
      // Taken down: not a job any more.
      ...story(41000, 'Gone (YC S20) Is Hiring', { dead: true }),
    });

    expect(HACKER_NEWS_JOBS.terms).toEqual({
      name: 'Hacker News',
      linksBack: false,
      fetchEvery: EVERY_20_MINUTES,
      key: 'none',
      links: 'listing',
    });
    expect(await HACKER_NEWS_JOBS.jobs(send)).toEqual([
      {
        source: 'hacker-news',
        sourceId: '41002',
        company: 'Northwind Freight',
        title: 'Fleet Planner',
        place: 'Sweden',
        listing: 'https://jobs.ashbyhq.com/northwind-freight/7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
        // When it was posted, as the story's `time` says it, in seconds.
        postedAt: 1796170000_000,
      },
      {
        source: 'hacker-news',
        sourceId: '41001',
        company: 'Tidewater',
        title: 'Open roles',
        place: '',
        listing: 'https://news.ycombinator.com/item?id=41001',
        postedAt: 1796170000_000,
        // A story with words of its own has them as its posting; one with only a link has none.
        posting: [{ markup: 'Write to us.' }],
      },
    ]);
    expect(asked[0]).toBe(`${API}/jobstories.json`);
  });

  it('reads at most the newest forty, and passes over what isn’t a job story', async () => {
    const ids = Array.from({ length: 45 }, (_, at) => 50_000 - at);
    const { send, asked } = network({
      [`${API}/jobstories.json`]: ids,
      ...story(50_000, 'Northwind Freight Is Hiring a Deck Hand'),
      [`${API}/item/49999.json`]: { id: 49999, type: 'story', title: 'Ask HN: Ferries?' },
    });

    const jobs = await HACKER_NEWS_JOBS.jobs(send);

    expect(jobs.map(({ sourceId }) => sourceId)).toEqual(['50000']);
    expect(asked).toHaveLength(1 + 40);
  });

  it('gives nothing where it doesn’t answer', async () => {
    expect(await HACKER_NEWS_JOBS.jobs(network({}).send)).toEqual([]);
  });
});
