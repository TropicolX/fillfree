import type { Page, Worker } from '@playwright/test';

/* How long a person waits for each press's answer, and whether a page of a list scrolls with its
   frames on time, on a processor slowed four times: an ordinary laptop next to the machines this
   runs on. */

/** What the page has heard since last asked: each press, and how long until its answer showed. */
interface Heard {
  presses: { name: string; duration: number }[];
}

/** How many times slower. */
const SLOWED = 4;

/**
 * Slows a worker as the page is slowed, which the browser does for a page's own thread alone: each
 * message takes that many times as long, and its answer goes out only after.
 */
const slowWorker = (worker: Worker): Promise<void> =>
  worker.evaluate((slowed) => {
    const answer = self.onmessage;
    self.onmessage = (message) => {
      const from = performance.now();
      answer?.call(self, message);
      const until = from + (performance.now() - from) * slowed;
      while (performance.now() < until);
    };
  }, SLOWED);

/**
 * What a press finds, among the presses heard: the wait from it to the words over the list that say
 * how many jobs there are. Those are found in another thread, so they come frames after the press's.
 */
export const FOUND = 'found';
/** How long to leave between two keys, in milliseconds, for each to be answered before the next. */
export const BETWEEN_KEYS = 500;

/** Slows the processor, and has each page opened from now on time its presses. */
export async function slowAndTimed(page: Page): Promise<void> {
  page.on('worker', (worker) => {
    // One that's gone with its page has nothing to slow.
    slowWorker(worker).catch(() => undefined);
  });
  // The browser's own timing of each press: from the key or click to the frame that shows its
  // answer.
  await page.addInitScript((found) => {
    const heard: Heard = { presses: [] };
    Object.assign(window, { heard });
    new PerformanceObserver((list) => {
      for (const { name, duration } of list.getEntries()) heard.presses.push({ name, duration });
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    const counted = () =>
      [...document.querySelectorAll('p')].find((line) => line.textContent.endsWith(' jobs'))
        ?.textContent;
    let pressed: { at: number; over: string | undefined } | undefined;
    for (const press of ['keydown', 'click']) {
      const hear = () => {
        pressed = { at: performance.now(), over: counted() };
      };
      addEventListener(press, hear, true);
    }
    new MutationObserver(() => {
      if (pressed === undefined || counted() === pressed.over) return;
      heard.presses.push({ name: found, duration: performance.now() - pressed.at });
      pressed = undefined;
    }).observe(document, { childList: true, characterData: true, subtree: true });
  }, FOUND);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWED });
}

/** The slowest press of these kinds since last asked, in milliseconds. */
export const slowest = (page: Page, kinds: readonly string[]): Promise<number> =>
  page.evaluate((kinds) => {
    const { heard } = window as unknown as { heard: Heard };
    const took = heard.presses.filter(({ name }) => kinds.includes(name));
    heard.presses = [];
    return Math.max(0, ...took.map(({ duration }) => duration));
  }, kinds);

/**
 * How long a page of a list may take to show once it's turned to: longer than a key's answer, as
 * every row of it is drawn anew.
 */
export const TURNED_WITHIN = 300;

/**
 * How long each press on a way in the list's pages takes to show the page it's to, in milliseconds,
 * the slowest of them: a link's page is drawn after the press is answered, so it's timed to its
 * rows.
 */
export async function slowestTurn(page: Page, names: readonly string[]): Promise<number> {
  const took: number[] = [];
  for (const name of names) {
    const link = page
      .getByRole('navigation', { name: 'Pages' })
      .getByRole('link', { name, exact: true });
    took.push(
      await link.evaluate(
        (pressed: HTMLAnchorElement) =>
          new Promise<number>((resolve) => {
            const first = () =>
              document.querySelector('ol[aria-label="Jobs"] > li')?.getAttribute('aria-posinset');
            const was = first();
            const from = performance.now();
            pressed.click();
            const look = () => {
              if (first() === was) requestAnimationFrame(look);
              else resolve(performance.now() - from);
            };
            requestAnimationFrame(look);
          }),
      ),
    );
  }
  return Math.max(...took);
}

/** How far a wheel turns the page each frame, in pixels: a quick turn of it. */
const A_TURN = 120;

/** How many times it's scrolled down and up again: enough frames for a slow one to be told by. */
const TIMES = 5;

/**
 * Every frame's time, the shortest first, as the page is scrolled down `to` so many pixels and back
 * up, over and over.
 */
export async function framesScrolling(page: Page, to: number): Promise<number[]> {
  await page.mouse.move(640, 600);
  await page.evaluate(() => {
    const drawn: number[] = [];
    let last = performance.now();
    const tick = (at: number) => {
      drawn.push(at - last);
      last = at;
      if (drawn.length < 100_000 && !(window as unknown as { scrolled?: true }).scrolled) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
    // Not `frames`, which every window has already.
    Object.assign(window, { drawn });
  });
  for (let time = 0; time < TIMES * 2; time += 1) {
    for (let gone = 0; gone < to; gone += A_TURN) {
      await page.mouse.wheel(0, time % 2 === 0 ? A_TURN : -A_TURN);
      await page.waitForTimeout(16);
    }
  }
  const frames = await page.evaluate(() => {
    Object.assign(window, { scrolled: true });
    return (window as unknown as { drawn: number[] }).drawn;
  });
  return frames.slice(1).sort((one, other) => one - other);
}
