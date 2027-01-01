import {
  test as base,
  chromium,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { API_SITES } from '../src/ai/sites';
import { launchWithRetry } from './launch';
import { FIXTURE_ORIGIN } from './server';

/**
 * The job boards' public APIs, as the side panel asks them where a job is and the feed reads an
 * employer's list (the application pages of the last four aren't). A test answers them with
 * `answerBoards`, and a live check lets them through.
 */
export const BOARD_APIS =
  /^https:\/\/(boards-api\.greenhouse\.io|api(\.eu)?\.lever\.co|api\.ashbyhq\.com|apply\.workable\.com\/api|[a-z0-9-]+\.recruitee\.com\/api|[a-z0-9.-]+\.teamtailor\.com\/jobs\.rss|[a-z0-9-]+\.jobs\.personio\.de\/xml|himalayas\.app\/jobs\/api|www\.workatastartup\.com\/jobs)(?:[/?]|$)/;

/**
 * The feed's other sources, which the background asks every 20 minutes, the first a minute after
 * a test's browser starts: Hacker News, Algolia's API for it, Remote OK, and Startup Jobs' feed
 * and API, once countries are chosen.
 * A context's routes reach the extension's service worker too, so nothing a test runs reaches
 * them, or the boards' APIs.
 */
export const FEED_APIS =
  /^https:\/\/(hacker-news\.firebaseio\.com|hn\.algolia\.com|remoteok\.com|(api\.)?startup\.jobs)\//;

/** The systems on which a job's posting is asked for as it's opened (`src/boards/job-systems.ts`). */
export const JOB_SYSTEMS =
  /^https:\/\/([a-z0-9-]+\.(applytojob\.com|bamboohr\.com|careerplug\.com|gupy\.io|hire\.trakstar\.com|homerun\.co|pinpointhq\.com|softgarden\.io|zohorecruit\.(com|com\.au|eu|in))|api\.gem\.com|recruiting\.paylocity\.com|www\.applitrack\.com)\//;

/** Where the job board's files are hosted, which the Jobs page's card has the background ask for. */
export const JOB_BOARD = /^https:\/\/jobs\.fillfree\.app\//;
/** Where the logos of its companies are, which any page with a company's tile asks for. */
export const LOGOS = /^https:\/\/logos\.fillfree\.app\//;

/** The production Chrome build; `pnpm e2e` builds it before the tests run. */
export const EXTENSION_PATH = resolve(import.meta.dirname, '../.output/chrome-mv3');

interface ExtensionFixtures {
  /**
   * Where to load the build: Playwright's Chromium, or an installed browser that takes
   * --load-extension, such as Microsoft Edge (`msedge`). Branded Chrome ignores it.
   */
  browserChannel: string;
  /** The fillfree build to load: the production Chrome build, or one a spec makes of its own. */
  extensionPath: string;
  /** More unpacked extensions to load next to fillfree. */
  extraExtensions: string[];
  /**
   * Sites the build's manifest grants up front, as the person's "Allow" would: Chromium can't
   * answer its own permission prompt in a test, so this loads a copy of the build that asks for
   * them as required.
   */
  grantedSites: readonly string[];
  /** More Chromium flags. */
  browserArgs: readonly string[];
  /**
   * The browser's time zone (its `TZ`), for the whole browser, its extension's background
   * included, where a test sets one; else this machine's.
   */
  browserZone: string | undefined;
  /**
   * Keeps the tab onboarding opens by itself on install (SPEC 4.1). Most tests close it first, so
   * it never meets the pages and tabs they count.
   */
  keepFirstRunTab: boolean;
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
}

export const test = base.extend<ExtensionFixtures>({
  browserChannel: ['chromium', { option: true }],
  extensionPath: [EXTENSION_PATH, { option: true }],
  extraExtensions: [[], { option: true }],
  grantedSites: [[], { option: true }],
  browserArgs: [[], { option: true }],
  browserZone: [undefined, { option: true }],
  keepFirstRunTab: [false, { option: true }],
  // A browser with the extension, and the first-run tab closed. Starting one can take most of a
  // test's 30 seconds on a busy machine, so it has time of its own and the test keeps its 30: up
  // to three starts of 20 seconds (launch.ts), and the first-run tab's wait.
  context: [
    async (
      {
        browserChannel,
        extensionPath,
        extraExtensions,
        grantedSites,
        browserArgs,
        browserZone,
        keepFirstRunTab,
        viewport,
        reducedMotion,
        locale,
      },
      use,
    ) => {
      const fillfree =
        grantedSites.length === 0 ? extensionPath : await granting(extensionPath, grantedSites);
      const paths = [fillfree, ...extraExtensions].join(',');
      const context = await launchWithRetry((timeout) =>
        chromium.launchPersistentContext('', {
          // The "chromium" channel runs the new headless mode, the only one of Playwright's Chromium
          // that loads extensions. Microsoft Edge's headless loads them too.
          channel: browserChannel,
          baseURL: FIXTURE_ORIGIN,
          // Playwright fits each new page's window to a viewport, which brings a minimised window
          // back: a test of one sets none (`viewport: null`). Only that is
          // passed on; any other leaves the default as it was.
          ...(viewport === null ? { viewport: null } : {}),
          // The browser's language (`navigator.language`), where a test sets one.
          ...(locale === undefined ? {} : { locale }),
          ...(browserZone === undefined ? {} : { env: { ...process.env, TZ: browserZone } }),
          reducedMotion,
          args: [
            `--disable-extensions-except=${paths}`,
            `--load-extension=${paths}`,
            ...browserArgs,
          ],
          timeout,
        }),
      );
      if (!keepFirstRunTab) await (await firstRunTab(context))?.close();
      // The job boards' public APIs, which the side panel asks where a job is, and the feed's
      // other sources, the job board's files and its logos: nothing reaches the real ones. A test
      // that wants an answer routes it after this (`answerBoards`, `hostBoard`, `hostLogos`).
      for (const apis of [BOARD_APIS, FEED_APIS, JOB_SYSTEMS, JOB_BOARD, LOGOS]) {
        await context.route(apis, (route) =>
          route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' }),
        );
      }
      // Nor does anything reach a real AI, but from a live check, which is there to ask one. The
      // panel asks for a story's choices as it reads a form, before a test could route its own page.
      if (process.env['LIVE_CHECKS'] !== '1') {
        for (const api of Object.values(API_SITES)) {
          // One with a server of its own here, by the browser's flags, answers from that.
          if (browserArgs.some((flag) => flag.includes(`MAP ${new URL(api).host} `))) continue;
          // A site's own pattern ends in one star, for the whole path. A route takes two for that.
          await context.route(`${api}*`, (route) =>
            route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' }),
          );
        }
      }
      await use(context);
      await context.close();
      if (fillfree !== extensionPath) await rm(fillfree, { recursive: true, force: true });
    },
    { scope: 'test', timeout: 90_000 },
  ],
  serviceWorker: async ({ context }, use) => {
    await use(await extensionWorker(context, 'fillfree'));
  },
  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },
});

export const { expect } = test;

/**
 * Turns motion on for `page`, for a test of the motion itself: the tests run with reduced motion
 * (playwright.config.ts). A file of only such tests turns it on for all of them instead, with
 * `test.use({ reducedMotion: 'no-preference' })`.
 */
export const withMotion = (page: Page) => page.emulateMedia({ reducedMotion: 'no-preference' });

/** The service worker of the loaded extension whose manifest has this name. */
export async function extensionWorker(context: BrowserContext, name: string): Promise<Worker> {
  for (;;) {
    for (const worker of context.serviceWorkers()) {
      if ((await worker.evaluate(() => chrome.runtime.getManifest().name)) === name) return worker;
    }
    // A worker that starts between the look and the wait is found on the next pass.
    await context.waitForEvent('serviceworker', { timeout: 500 }).catch(() => undefined);
  }
}

const isOnboarding = (page: Page) => new URL(page.url()).pathname === '/onboarding.html';

/**
 * The tab onboarding opened by itself, once it's there, or undefined if none opens in `wait` ms.
 * It comes within a second as a rule; the long wait is for a slow machine, where a tab that opened
 * after the fixture gave up would take focus from a test.
 */
export async function firstRunTab(
  context: BrowserContext,
  wait = 15_000,
): Promise<Page | undefined> {
  const until = Date.now() + wait;
  for (;;) {
    const tab = context.pages().find(isOnboarding);
    if (tab !== undefined || Date.now() > until) return tab;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** A copy of the build whose manifest grants `sites` at install. */
async function granting(build: string, sites: readonly string[]): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'fillfree-granted-'));
  await cp(build, copy, { recursive: true });
  const manifestPath = join(copy, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    host_permissions: string[];
  };
  manifest.host_permissions.push(...sites);
  await writeFile(manifestPath, JSON.stringify(manifest));
  return copy;
}
