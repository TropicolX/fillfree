import type { Page } from '@playwright/test';

/** How many of the page's animations, by the names their keyframes are given, match `pattern`. */
export const playing = (page: Page, pattern: string) =>
  page.evaluate(
    (source) =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation instanceof CSSAnimation && new RegExp(source).test(animation.animationName),
        ).length,
    pattern,
  );

/**
 * Holds a moment where it starts, until what it gives is called: every animation, those to come too,
 * and every timer set from now on for a tenth of a second or more, as one takes away what the moment
 * leaves behind. On a slow machine a moment was over, and its animations no longer the page's,
 * before a test could count them.
 */
export async function holdMoment(page: Page): Promise<() => Promise<void>> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Animation.enable');
  await devtools.send('Animation.setPlaybackRate', { playbackRate: 0 });
  await page.evaluate(() => {
    const { setTimeout: set, clearTimeout: clear } = globalThis;
    const waiting = new Map<number, () => void>();
    let last = 0;
    window.setTimeout = ((run: (...given: unknown[]) => void, delay = 0, ...given: unknown[]) => {
      if (delay < 100) return set(run, delay, ...given);
      last -= 1;
      waiting.set(last, () => {
        run(...given);
      });
      return last;
    }) as typeof setTimeout;
    window.clearTimeout = (id) => {
      if (typeof id !== 'number' || !waiting.delete(id)) clear(id);
    };
    const letGo = () => {
      Object.assign(window, { setTimeout: set, clearTimeout: clear });
      for (const run of waiting.values()) run();
    };
    Object.assign(window, { letGo });
  });
  return async () => {
    await devtools.send('Animation.setPlaybackRate', { playbackRate: 1 });
    await devtools.detach();
    await page.evaluate(() => {
      (window as unknown as { letGo: () => void }).letGo();
    });
  };
}
