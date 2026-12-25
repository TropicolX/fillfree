import { describe, expect, it } from 'vitest';
import { PAGE_TEXT_RULE } from '../ai/prompt';
import type { Provider, SearchRequest, Source } from '../ai/provider';
import { scriptedProvider } from '../ai/scripted-provider';
import type { Listing } from './job';
import { PAGE_SEARCHES, searchCost, searchedPage } from './search-page';

/* Made-up listings, a person's AI that searches, and employers' boards that answer as real ones do. */

const listing = (more: Partial<Listing> = {}): Listing => ({
  source: 'remote-harbour',
  sourceId: 'rh-90412',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: 'https://remote-harbour.example/jobs/rh-90412',
  ...more,
});

/** An AI whose search finds these pages, and keeps what it was asked. */
function searching(found: readonly Source[]) {
  const asked: SearchRequest[] = [];
  const ai: Provider = Object.assign(
    scriptedProvider([], {
      id: 'claude',
      ref: { kind: 'anthropic' },
      capabilities: {
        strong: true,
        structured: true,
        streaming: true,
        contextTokens: 200_000,
        webSearch: { perSearch: 0.01, quotes: true },
      },
    }),
    {
      search: (request: SearchRequest) => {
        asked.push(request);
        return Promise.resolve({
          text: 'Here.',
          sources: found,
          quoted: [],
          searches: 1,
          model: 'claude',
        });
      },
    },
  );
  return { ai, asked };
}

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

/** A Greenhouse board's public list of its jobs. */
const greenhouse = (...jobs: [number, string][]) => ({
  jobs: jobs.map(([id, title]) => ({ id, title, location: { name: 'Ystad, Sweden' } })),
});
const page = (url: string) => ({ url, title: '' });
const POSTING = 'https://job-boards.greenhouse.io/northwind-careers/jobs/4417702';
const FORM = 'https://job-boards.greenhouse.io/embed/job_app?for=northwind-careers&token=4417702';
const NORTHWIND = 'https://boards-api.greenhouse.io/v1/boards/northwind-careers/jobs';
const at = () => 5_000;

describe('a job’s page, found with the person’s AI’s web search', () => {
  it('is a posting the search found, once its board lists the job under the listing’s title', async () => {
    const { ai, asked } = searching([page('https://northwind.example/careers'), page(POSTING)]);
    const { send } = boards({ [NORTHWIND]: greenhouse([4417702, 'Fleet Planner']) });

    expect(await searchedPage(listing(), ai, send, at)).toEqual({
      state: 'found',
      posting: {
        board: 'greenhouse',
        company: 'northwind-careers',
        job: '4417702',
        applying: true,
      },
      address: FORM,
      from: 'search',
      at: 5_000,
    });
    // The listing's words go only as page content, and the searches are capped.
    const [request] = asked;
    expect(request?.maxSearches).toBe(PAGE_SEARCHES);
    expect(request?.messages[0]?.content).toContain(PAGE_TEXT_RULE);
    expect(request?.messages[1]?.content).toMatch(
      /<page_content source="https:\/\/remote-harbour\.example\/jobs\/rh-90412">\nFleet Planner\nNorthwind Freight\nYstad, Sweden\n<\/page_content>/,
    );
  });

  it('isn’t a posting on a board named for another company, or listing another title', async () => {
    const elsewhere = 'https://job-boards.greenhouse.io/northwindlabs/jobs/9001';
    const { ai } = searching([page(elsewhere), page(POSTING)]);
    const { send } = boards({
      'https://boards-api.greenhouse.io/v1/boards/northwindlabs/jobs': greenhouse([
        9001,
        'Fleet Planner',
      ]),
      [NORTHWIND]: greenhouse([4417702, 'Senior Fleet Planner']),
    });

    expect(await searchedPage(listing(), ai, send, at)).toEqual({ state: 'missing', at: 5_000 });
  });

  it('is one page where the search found one job at two addresses', async () => {
    // Greenhouse's older host, and the newer one, for the same job.
    const older = 'https://boards.greenhouse.io/northwind-careers/jobs/4417702';
    const { ai } = searching([page(older), page(POSTING)]);
    const { send } = boards({ [NORTHWIND]: greenhouse([4417702, 'Fleet Planner']) });

    expect(await searchedPage(listing(), ai, send, at)).toMatchObject({
      state: 'found',
      address: FORM,
    });
  });

  it('is the person’s to choose where the employer’s board lists it twice', async () => {
    const second = 'https://job-boards.greenhouse.io/northwind-careers/jobs/4417703';
    const { ai } = searching([page(POSTING), page(second)]);
    const { send } = boards({
      [NORTHWIND]: greenhouse([4417702, 'Fleet Planner'], [4417703, 'Fleet Planner (Remote)']),
    });

    expect(await searchedPage(listing(), ai, send, at)).toMatchObject({
      state: 'several',
      choices: [
        { posting: { job: '4417702' }, title: 'Fleet Planner' },
        { posting: { job: '4417703' }, title: 'Fleet Planner (Remote)' },
      ],
    });
  });

  it('is missing where the person’s AI can’t search, with nothing asked', async () => {
    const ai = scriptedProvider([]);
    const { send, asked } = boards();

    expect(await searchedPage(listing(), ai, send, at)).toEqual({ state: 'missing', at: 5_000 });
    expect(asked).toEqual([]);
    expect(searchCost(ai)).toBeUndefined();
  });

  it('costs at most its searches at the AI’s price, said first', () => {
    expect(searchCost(searching([]).ai)).toBeCloseTo(PAGE_SEARCHES * 0.01);
  });
});
