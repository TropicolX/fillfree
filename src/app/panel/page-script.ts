import { browser } from 'wxt/browser';
import { logger } from '../../lib/logger';
import { holdsAForm } from '../../page/form-on-page';
import { createSiteAccess } from '../../permissions/access';
import { takesPageScript } from '../../permissions/hosts';
import { pagesPressed } from '../../permissions/pages-pressed';

/*
 * fillfree's page script put into a tab where the browser didn't put it in by itself: a page of a
 * site the person allowed (SPEC 2.7). The manifest puts it only into the boards' application pages
 * and LinkedIn, so on any other site the side panel's look and the agent's search for its form put
 * it in as they find nothing answering, and read the page again. Beside a page of a site the
 * person hasn't allowed, once they press fillfree's icon on it, the panel asks to be allowed there
 * where the page holds a form.
 */

/** The page script as the build names it (`src/entrypoints/job-page.content.ts`). */
const PAGE_SCRIPT = '/content-scripts/job-page.js' as const;

/** The parts of the browser putting the script in uses, so a test can stand in for them. */
export interface Putting {
  tabs: { get: (tabId: number) => Promise<{ url?: string }> };
  /** Whether the person let fillfree be on the site at an address (`createSiteAccess`). */
  mayUse: (address: string) => Promise<boolean>;
  scripting: {
    executeScript: (injection: {
      target: { tabId: number; allFrames: true };
      files: (typeof PAGE_SCRIPT)[];
    }) => Promise<unknown>;
  };
}

/** The parts of the browser counting a page's fields uses, so a test can stand in for them. */
export interface Counting {
  tabs: Putting['tabs'];
  mayUse: Putting['mayUse'];
  /** Whether the person pressed fillfree's icon on the page a tab shows (`pagesPressed`). */
  pressedOn: (tabId: number, address: string) => Promise<boolean>;
  scripting: {
    executeScript: (injection: {
      target: { tabId: number };
      func: typeof holdsAForm;
    }) => Promise<{ result?: unknown }[]>;
  };
}

const inBrowser = () => ({
  tabs: browser.tabs,
  scripting: browser.scripting,
  mayUse: createSiteAccess().has,
  pressedOn: pagesPressed().has,
});

/**
 * A tab's page as fillfree may take it: its address, where the browser gives one, on a site
 * fillfree doesn't require (`takesPageScript`), and whether the person allowed the site. The
 * browser gives a tab's address only for a site it lets fillfree into, or for a press on it.
 */
async function pageIn(
  tabId: number,
  { tabs, mayUse }: Pick<Putting, 'tabs' | 'mayUse'>,
): Promise<{ url: string; allowed: boolean } | undefined> {
  const url = await tabs.get(tabId).then(
    (tab) => tab.url,
    () => undefined,
  );
  if (url === undefined || !takesPageScript(url)) return undefined;
  const allowed = await mayUse(url).catch(() => false);
  return { url, allowed };
}

/**
 * Whether the site at an address is one to ask the person for: one fillfree could be allowed on,
 * as it doesn't come allowed there (`takesPageScript`), and isn't yet. Where the browser can't say,
 * it isn't asked for.
 */
export async function isToAsk(
  address: string,
  { mayUse }: Pick<Putting, 'mayUse'> = inBrowser(),
): Promise<boolean> {
  if (!takesPageScript(address)) return false;
  try {
    return !(await mayUse(address));
  } catch (error) {
    logger.warn('Page script: the browser didn’t say whether a site is allowed', error);
    return false;
  }
}

/**
 * Puts fillfree's page script into every frame of a tab on a site the person allowed, and says
 * whether it did. Not on a page of a site fillfree requires (`takesPageScript`), nor on one the
 * browser shows fillfree for a press alone, as the page's menu does: that press reads the job,
 * and nothing more. A frame where the script runs already keeps the one it has (`startsOnce`). A
 * tab gone meanwhile takes nothing; where the browser refuses, that's logged and nothing went in.
 */
export async function putPageScriptIn(
  tabId: number,
  { tabs, mayUse, scripting }: Putting = inBrowser(),
): Promise<boolean> {
  const page = await pageIn(tabId, { tabs, mayUse });
  if (page?.allowed !== true) return false;
  try {
    await scripting.executeScript({ target: { tabId, allFrames: true }, files: [PAGE_SCRIPT] });
    return true;
  } catch (error) {
    logger.warn('Page script: the browser didn’t let fillfree’s script into the page', error);
    return false;
  }
}

/**
 * The address of a page the panel asks to be allowed on: one the person pressed fillfree's icon
 * on, on a site they haven't allowed, that holds a form (`holdsAForm`, counted once in the page,
 * which keeps nothing of it). Nothing where any of that isn't so: fillfree goes into no page to
 * count unasked, even where the browser lets it. Where the browser won't let the count in, as on
 * its own web store, that's logged.
 */
export async function formToAllowIn(
  tabId: number,
  { tabs, mayUse, pressedOn, scripting }: Counting = inBrowser(),
): Promise<string | undefined> {
  const page = await pageIn(tabId, { tabs, mayUse });
  if (page === undefined || page.allowed) return undefined;
  try {
    if (!(await pressedOn(tabId, page.url))) return undefined;
    const [counted] = await scripting.executeScript({ target: { tabId }, func: holdsAForm });
    return counted?.result === true ? page.url : undefined;
  } catch (error) {
    logger.warn('Page script: the browser didn’t let fillfree count the page’s fields', error);
    return undefined;
  }
}
