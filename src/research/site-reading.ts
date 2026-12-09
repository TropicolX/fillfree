import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import type { PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import { partsOf } from '../boards/description';
import { hooksOnPages, MOST_TEXT, postingText, siteHooksTask, type ModelHooks } from './ai-hooks';
import type { Hook } from './hooks';
import { MOST_PAGES, type Site } from './site';

/*
 * Reading a company's own site for hooks, once the person has asked for it and the browser lets
 * fillfree. Each page is read as it would show, as a posting is (`unseenIn`), and goes to their AI
 * as data; a hook is kept only where its passage is on a page fillfree read, word for word. A
 * line written for an AI is found and shown, never followed (SPEC 2.4).
 */

/** What reading a site gave: its hooks and the lines on it written for an AI, or nothing read. */
export type SiteReading =
  { read: true; hooks: Hook[]; planted: PlantedInstruction[] } | { read: false };

/** How long a page may take to come. */
const PAGE_WAIT = 10_000;
/** The most characters of a page read: its pages together are a posting's worth (`MOST_TEXT`). */
export const MOST_PAGE_TEXT = MOST_TEXT / MOST_PAGES;
/** What a web page comes as. */
const WEB_PAGE = /^(?:text\/html|application\/xhtml\+xml)\b/i;

/** Whether an address is on a site: its domain, or a host under it. */
const onSite = (address: string, domain: string) => {
  const { hostname } = new URL(address);
  return hostname === domain || hostname.endsWith(`.${domain}`);
};

/**
 * A page's words as a person would see them, cut where they're long, under its address. Nothing
 * where it doesn't come, isn't a web page, ends up off the site, or shows no words, as a page
 * drawn by its scripts doesn't.
 */
async function readPage(
  address: string,
  domain: string,
  send: typeof fetch,
): Promise<PageText | undefined> {
  try {
    // No cookies: their site never learns who is looking.
    const answer = await send(address, {
      credentials: 'omit',
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(PAGE_WAIT),
    });
    // Where it ended up, past any redirect: an answer made here has no address of its own.
    const landed = answer.url === '' ? address : answer.url;
    const kind = answer.headers.get('content-type') ?? '';
    if (!answer.ok || !WEB_PAGE.test(kind) || !onSite(landed, domain)) return undefined;
    const text = postingText(partsOf(await answer.text())).slice(0, MOST_PAGE_TEXT);
    return text === '' ? undefined : { source: address, text };
  } catch {
    return undefined;
  }
}

/**
 * The hooks on a company's site (`siteOf`): its pages read together, with no cookies, their AI
 * asked once (`ask` runs the request), and each hook checked against the page it's on. Nothing
 * read where no page could be, or their AI's request fails. `board` is the employer's name on
 * its board.
 */
export async function readSite(
  site: Site,
  board: string,
  ask: (task: Task<ModelHooks>) => Promise<ModelHooks>,
  send: typeof fetch = fetch,
): Promise<SiteReading> {
  const read = await Promise.all(site.pages.map((page) => readPage(page, site.domain, send)));
  const pages = read.filter((page) => page !== undefined);
  if (pages.length === 0) return { read: false };
  const found = await ask(siteHooksTask(pages)).catch(() => undefined);
  if (found === undefined) return { read: false };
  return {
    read: true,
    hooks: hooksOnPages(found.hooks, pages, board, (page) => ({ source: 'site', page })),
    planted: findPlantedInstructions(pages),
  };
}
