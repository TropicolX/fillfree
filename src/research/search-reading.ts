import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import { buildMessages, type PageText } from '../ai/prompt';
import type { SearchAnswer, WebSearch } from '../ai/provider';
import type { Task } from '../ai/run-task';
import { hooksOnPages, MOST_TEXT, searchHooksTask } from './ai-hooks';
import type { Hook } from './hooks';

/*
 * Searching the web for hooks about a company with their AI's own search, once the person has
 * asked for it, its price said first.
 * Only what the search quotes from the pages it cites is read: those words go to their
 * AI as data, a page a block, and a hook is kept only where its passage is in one thing the search
 * quoted from its page, word for word. A line written for an AI is found and shown, never followed
 * (SPEC 2.4).
 */

/** What a web search gave: its hooks and the lines it quoted written for an AI, or nothing read. */
export type SearchReading =
  { read: true; hooks: Hook[]; planted: PlantedInstruction[] } | { read: false };

/** The most searches one look for a company may run, each one charged. */
export const COMPANY_SEARCHES = 2;

/**
 * The most a look for a company may cost, in US dollars, before the tokens its results add: said
 * before it runs. Nothing for a search that quotes nothing, which isn't offered.
 */
export const searchPrice = (search: WebSearch | undefined): number | undefined =>
  search?.quotes === true ? COMPANY_SEARCHES * search.perSearch : undefined;

/** The company to look for: its name, the job's posting it's named in, and its site if known. */
export interface Company {
  name: string;
  /** The posting's address, which the name and site come from. */
  posting: string;
  /** The domain of its own site, where the posting links to one (`siteOf`). */
  domain?: string;
}

const SYSTEM =
  'You search the web for what a company says about itself and what is reported about it: what ' +
  'it makes or does, its mission, how it works and how it treats its people. Use its own site ' +
  'where you can, and cite every page you use.';

/** The one request that searches, on an AI whose own search quotes the pages it cites. */
export const companySearchTask = (company: Company): Task<SearchAnswer> => ({
  name: 'search the web for company hooks',
  needs: { search: true, quotes: true },
  async run(provider, signal) {
    if (provider.search === undefined) throw new Error('This AI can’t search the web.');
    const answer = await provider.search({
      messages: buildMessages({
        system: SYSTEM,
        task: 'Search the web for the company above, and say what a person could honestly say drew them to it, citing each page.',
        pages: [{ source: company.posting, text: [company.name, company.domain ?? ''].join('\n') }],
      }),
      maxSearches: COMPANY_SEARCHES,
      ...(signal === undefined ? {} : { signal }),
    });
    return { value: answer, model: answer.model, ...(answer.usage ? { usage: answer.usage } : {}) };
  },
});

/**
 * What the search quoted, cut so it's a posting's worth together (`MOST_TEXT`): each page with its
 * passages together, a line each, in the order first cited, for their AI to read; and each
 * passage on its own, as sent, to check a hook against and find lines written for an AI in. Each
 * passage is a citation's, from anywhere on the page, so a hook's passage must be in one: words
 * that run from the end of one into the next aren't the page's.
 */
function quotedPages(quoted: SearchAnswer['quoted']): { pages: PageText[]; passages: PageText[] } {
  const pages: PageText[] = [];
  const passages: PageText[] = [];
  let left = MOST_TEXT;
  for (const { url, words } of quoted) {
    const kept: string[] = [];
    for (const each of words) {
      // A passage after the page's first starts a line of its own, which counts too.
      const room = left - (kept.length > 0 ? 1 : 0);
      if (room <= 0) break;
      const cut = each.slice(0, room);
      kept.push(cut);
      left = room - cut.length;
    }
    if (kept.length === 0) break;
    pages.push({ source: url, text: kept.join('\n') });
    passages.push(...kept.map((text) => ({ source: url, text })));
  }
  return { pages, passages };
}

/**
 * The hooks a web search for the company finds: their AI's own search (`companySearchTask`), then
 * one more request for the hooks in what it quoted (`searchHooksTask`), each hook checked against
 * one passage quoted from its page; `run` runs each request on their AI. Nothing read where either
 * request fails, and nothing to tick where the search quoted nothing. `board` is the employer's
 * name on its board.
 */
export async function searchCompany(
  company: Company,
  board: string,
  run: <T>(task: Task<T>) => Promise<T>,
): Promise<SearchReading> {
  const answer = await run(companySearchTask(company)).catch(() => undefined);
  if (answer === undefined) return { read: false };
  const { pages, passages } = quotedPages(answer.quoted);
  if (pages.length === 0) return { read: true, hooks: [], planted: [] };
  const found = await run(searchHooksTask(pages)).catch(() => undefined);
  if (found === undefined) return { read: false };
  return {
    read: true,
    hooks: hooksOnPages(found.hooks, passages, board, (page) => ({ source: 'search', page })),
    planted: findPlantedInstructions(passages),
  };
}
