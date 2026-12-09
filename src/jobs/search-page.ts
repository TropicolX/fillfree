import { buildMessages } from '../ai/prompt';
import type { Provider } from '../ai/provider';
import { onItsBoard, type Found } from '../boards/lookup';
import { boardNamedFor, titlesAmong } from '../boards/names';
import { applicationOf, postingAt } from '../boards/posting';
import { Application, LONGEST_WORDS, MOST_CHOICES, type Listing } from './job';

/** The most searches finding one job's page may run, each one charged. */
export const PAGE_SEARCHES = 2;

/**
 * The most finding one job's page with the person's AI may cost, in US dollars, before the tokens
 * its results add: said before it runs. Nothing for an AI that can't search.
 */
export const searchCost = ({ capabilities }: Provider): number | undefined =>
  capabilities.webSearch === undefined
    ? undefined
    : PAGE_SEARCHES * capabilities.webSearch.perSearch;

const SYSTEM =
  "You find where a job is applied to: the employer's own application page for it, on their own " +
  'job board or careers site, never a job board that only lists it. Search the web for it.';

/**
 * Where a job is applied to, found with the person's AI's own web search, where `applicationFor`
 * found nothing. The listing's words go to the model only as page content (SPEC
 * 2.4). Of the pages the search found, only postings on a board fillfree reads count, and each
 * only once that board confirms it: the job listed there under the listing's title, on a board
 * named for the company. One confirmed is the employer's page; several are the person's to choose
 * from; none leaves the job missing, for the person to find. The cost is
 * said before this runs (`searchCost`); a search that fails throws, as any AI request does.
 */
export async function searchedPage(
  listing: Listing,
  ai: Provider,
  send: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<Application> {
  if (ai.search === undefined) return { state: 'missing', at: now() };
  const answer = await ai.search({
    messages: buildMessages({
      system: SYSTEM,
      task: 'Find the application page for the job above. Reply with its address.',
      pages: [
        {
          source: listing.listing,
          text: [listing.title, listing.company, listing.place ?? ''].join('\n'),
        },
      ],
    }),
    maxSearches: PAGE_SEARCHES,
  });
  // One job, once: a search can find it at two addresses (a Lever posting and its form,
  // Greenhouse's old and new hosts), which name the same board, employer and job.
  const postings = [
    ...new Map(
      answer.sources.flatMap(({ url }) => {
        const posting = postingAt(url);
        if (posting?.job === undefined) return [];
        const key = [posting.board, posting.eu ?? '', posting.company ?? '', posting.job].join(' ');
        return [[key, posting] as const];
      }),
    ).values(),
  ];
  const checked = await Promise.all(postings.map((posting) => onItsBoard(posting, send)));
  const confirmed = checked.filter((found): found is Found => {
    if (found?.posting.company === undefined) return false;
    return (
      boardNamedFor(found.posting.company, listing.company) &&
      titlesAmong(listing.title, [found.title]).length > 0
    );
  });
  const [only, ...more] = confirmed;
  if (only === undefined) return { state: 'missing', at: now() };
  if (more.length > 0) {
    const choices = confirmed.slice(0, MOST_CHOICES).map(({ posting, title, place }) => ({
      posting,
      title: title.slice(0, LONGEST_WORDS),
      place: place.slice(0, LONGEST_WORDS),
    }));
    return (
      Application.safeParse({ state: 'several', choices, at: now() }).data ?? {
        state: 'missing',
        at: now(),
      }
    );
  }
  const address = applicationOf(only.posting);
  if (address === undefined) return { state: 'missing', at: now() };
  return (
    Application.safeParse({
      state: 'found',
      posting: only.posting,
      address,
      from: 'search',
      at: now(),
    }).data ?? { state: 'missing', at: now() }
  );
}
