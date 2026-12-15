import { browser } from 'wxt/browser';
import { logger } from '../../lib/logger';
import { takesPageScript } from '../../permissions/hosts';

/*
 * fillfree's page script put into a tab where the browser didn't put it in by itself: a page of a
 * site the person allowed (SPEC 2.7). The manifest puts it only into the boards' application pages
 * and LinkedIn, so on any other site the side panel's look and the agent's search for its form put
 * it in as they find nothing answering, and read the page again.
 */

/** The page script as the build names it (`src/entrypoints/job-page.content.ts`). */
const PAGE_SCRIPT = '/content-scripts/job-page.js' as const;

/** The parts of the browser putting the script in uses, so a test can stand in for them. */
export interface Putting {
  tabs: { get: (tabId: number) => Promise<{ url?: string }> };
  scripting: {
    executeScript: (injection: {
      target: { tabId: number; allFrames: true };
      files: (typeof PAGE_SCRIPT)[];
    }) => Promise<unknown>;
  };
}

/**
 * Puts fillfree's page script into every frame of a tab it may read, and says whether it did. The
 * browser tells fillfree a tab's address only where it may use the site, or where a press let it
 * into the tab, so a tab with no address is left alone, as is a page of a site fillfree requires
 * (`takesPageScript`). A frame where the script runs already keeps the one it has (`startsOnce`).
 * A tab gone meanwhile takes nothing; where the browser refuses, as on its own pages, that's
 * logged and nothing went in.
 */
export async function putPageScriptIn(
  tabId: number,
  { tabs, scripting }: Putting = browser,
): Promise<boolean> {
  const url = await tabs.get(tabId).then(
    (tab) => tab.url,
    () => undefined,
  );
  if (url === undefined || !takesPageScript(url)) return false;
  try {
    await scripting.executeScript({ target: { tabId, allFrames: true }, files: [PAGE_SCRIPT] });
    return true;
  } catch (error) {
    logger.warn('Page script: the browser didn’t let fillfree’s script into the page', error);
    return false;
  }
}
