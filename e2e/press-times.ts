import type { Page } from '@playwright/test';

/* How long a person waits for each press's answer, and whether a list scrolls with its frames on
   time, on a processor slowed four times: an ordinary laptop next to the machines this runs on. */

/** What the page has heard since last asked: each press, and how long until its answer showed. */
interface Heard {
  presses: { name: string; duration: number }[];
}

/** Slows the processor, and has each page opened from now on time its presses. */
export async function slowAndTimed(page: Page): Promise<void> {
  // The browser's own timing of each press: from the key or click to the frame that shows its
  // answer.
  await page.addInitScript(() => {
    const heard: Heard = { presses: [] };
    Object.assign(window, { heard });
    new PerformanceObserver((list) => {
      for (const { name, duration } of list.getEntries()) heard.presses.push({ name, duration });
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

/** The slowest press of these kinds since last asked, in milliseconds. */
export const slowest = (page: Page, kinds: readonly string[]): Promise<number> =>
  page.evaluate((kinds) => {
    const { heard } = window as unknown as { heard: Heard };
    const took = heard.presses.filter(({ name }) => kinds.includes(name));
    heard.presses = [];
    return Math.max(0, ...took.map(({ duration }) => duration));
  }, kinds);

/** How far a wheel turns the page each frame: two thirds of a screen, as a hard fling does. */
const A_FLING = 600;

/** Every frame's time, the shortest first, as the page is flung down `to` so many pixels. */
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
  for (let down = 0; down < to; down += A_FLING) {
    await page.mouse.wheel(0, A_FLING);
    await page.waitForTimeout(16);
  }
  const frames = await page.evaluate(() => {
    Object.assign(window, { scrolled: true });
    return (window as unknown as { drawn: number[] }).drawn;
  });
  return frames.slice(1).sort((one, other) => one - other);
}
