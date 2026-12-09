import { describe, expect, it } from 'vitest';
import type { Capabilities, SearchRequest } from '../../ai/provider';
import type { ProviderKind } from '../../ai/providers';
import { runTask, type Task } from '../../ai/run-task';
import type { UsageApplication } from '../../ai/usage-log';
import { scriptedProvider } from '../../ai/scripted-provider';
import type { PostingPart } from '../../boards/description';
import { webSearchService } from './web-search-service';

/* The why card's web search for a made-up company, in the side panel (SPEC 4.14). */

const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const DOMAIN = 'practicestudio.example';
/** A made-up posting that names its company and links to its site. */
const PARTS: PostingPart[] = [
  {
    headings: ['About Practice Studio'],
    lines: ['We keep 12 islands connected all year.'],
    links: [`https://www.${DOMAIN}/crews`],
  },
];
const QUOTES = { webSearch: { perSearch: 0.01, quotes: true } } satisfies Partial<Capabilities>;

/** One of their AIs: its kind, what it can do, and every search asked of it. */
function ai(kind: ProviderKind, capabilities: Partial<Capabilities> = {}, label?: string) {
  const searched: SearchRequest[] = [];
  const provider = Object.assign(
    scriptedProvider([], {
      id: kind,
      ref: label === undefined ? { kind } : { kind, label },
      capabilities,
    }),
    {
      search: (request: SearchRequest) => {
        searched.push(request);
        return Promise.reject(new Error('No search in this test.'));
      },
    },
  );
  return { provider, searched };
}

/** The service, with their AIs, the posting and every task asked of their AI. */
function service(
  connected: ReturnType<typeof ai>['provider'][],
  /** The posting, or `null` where it can't be read. */
  read: { company: string; parts: readonly PostingPart[] } | null = {
    company: 'practice-studio',
    parts: PARTS,
  },
) {
  const asked: string[] = [];
  const askedFor: (UsageApplication | undefined)[] = [];
  const made = webSearchService({
    ais: () => Promise.resolve({ connected, spent: {} }),
    posting: () => Promise.resolve(read ?? undefined),
    ask: <T>(task: Task<T>, application?: UsageApplication) => {
      asked.push(task.name);
      askedFor.push(application);
      return runTask(task, {
        connected,
        log: { record: () => Promise.resolve() },
        retry: { sleep: () => Promise.resolve(), random: () => 0 },
      });
    },
  });
  return { ...made, asked, askedFor };
}

describe('the why card’s web search for the company', () => {
  it('offers one where the posting names the company and their AI’s search quotes its pages, saying whose account pays and about what', async () => {
    const anthropic = service([ai('anthropic', QUOTES).provider]);
    expect(await anthropic.find(POSTING)).toEqual({
      name: 'Practice Studio',
      account: 'Anthropic',
      price: 0.02,
    });
    const openRouter = service([
      ai('openrouter', { webSearch: { perSearch: 0.007, quotes: true } }, 'Work OpenRouter')
        .provider,
    ]);
    // The provider pays, by its own name, whatever they've called the connection.
    expect(await openRouter.find(POSTING)).toEqual({
      name: 'Practice Studio',
      account: 'OpenRouter',
      price: 0.014,
    });
    // An AI that can't search is passed by for one that can.
    const both = service([ai('ollama').provider, ai('anthropic', QUOTES).provider]);
    expect(await both.find(POSTING)).toMatchObject({ account: 'Anthropic' });
    // Nothing is asked of their AI to offer it.
    expect([...anthropic.asked, ...openRouter.asked, ...both.asked]).toEqual([]);
  });

  it('offers none where no AI of theirs searches with quotes, or the posting doesn’t name the company', async () => {
    const offers = [
      service([ai('openai', { webSearch: { perSearch: 0.01, quotes: false } }).provider]),
      service([ai('ollama').provider]),
      service([]),
      service([ai('anthropic', QUOTES).provider], {
        company: 'practice-studio',
        parts: [{ headings: ['About us'], lines: ['We keep 12 islands connected all year.'] }],
      }),
      service([ai('anthropic', QUOTES).provider], null),
    ];
    for (const made of offers) {
      expect(await made.find(POSTING)).toBeUndefined();
      // Nothing to run at a press, either.
      expect(await made.run(POSTING)).toEqual({ read: false });
      expect(made.asked).toEqual([]);
    }
  });

  it('searches at the press, on their AI, for the company as its posting names it, with its own site', async () => {
    const theirs = ai('anthropic', QUOTES);
    const made = service([theirs.provider]);
    await made.find(POSTING);

    // Their AI's search fails here: what's asked of it is what's checked (`searchCompany` has
    // its own tests). It's asked for the application the card is at.
    const here = { address: POSTING, title: 'Harbour Pilot at Practice Studio' };
    expect(await made.run(POSTING, here)).toEqual({ read: false });
    expect(made.asked).toEqual(['search the web for company hooks']);
    expect(made.askedFor).toEqual([here]);
    const said = theirs.searched[0]?.messages.map(({ content }) => content).join('\n') ?? '';
    expect(said).toContain(
      `<page_content source="${POSTING}">\nPractice Studio\n${DOMAIN}\n</page_content>`,
    );
  });

  it('runs nothing for a posting it never offered a search for', async () => {
    const made = service([ai('anthropic', QUOTES).provider]);
    await made.find(POSTING);
    expect(await made.run('https://job-boards.greenhouse.io/practice-studio/jobs/4200')).toEqual({
      read: false,
    });
    expect(made.asked).toEqual([]);
  });
});
