import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openGallery } from './gallery';

/*
 * Onboarding's moments (SPEC 4.1): they play once, quickly, and settle; nothing loops; and with
 * reduced motion each one is an instant change to the same final screen.
 */

// Its tests are of the motion itself, which the rest run without (playwright.config.ts).
test.use({ reducedMotion: 'no-preference' });

/** Pixels either side of the highlighter's edge, which its rounding and smoothing may tint. */
const CLEAR = 8;

/** A picture of the word as it's drawn now: its width, and its pixels as RGBA. */
interface Picture {
  width: number;
  data: number[];
}

/**
 * The word as it's drawn now, only the pixels wholly inside its box: a picture of an element starts
 * on the whole pixel at or before its edge, so a word that sits a fraction off one would bring in a
 * row of what's round it, the ground above the yellow.
 */
async function pictureOf(page: Page, word: Locator): Promise<Picture> {
  const png = await word.screenshot();
  const box = await word.boundingBox();
  if (box === null) throw new Error('The word isn’t on screen.');
  const inside = {
    x: Math.ceil(box.x) - Math.floor(box.x),
    y: Math.ceil(box.y) - Math.floor(box.y),
    width: Math.floor(box.x + box.width) - Math.ceil(box.x),
    height: Math.floor(box.y + box.height) - Math.ceil(box.y),
  };
  return page.evaluate(
    async ({ bytes, inside }) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('No canvas to read the picture with.');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(inside.x, inside.y, inside.width, inside.height);
      return { width: inside.width, data: [...data] };
    },
    { bytes: [...png], inside },
  );
}

/**
 * The word drawn plainly, once, in `fill`, without the copies its sweep draws it with: how it should
 * look where the sweep has yet to start, and once it's done.
 */
async function plainly(page: Page, word: Locator, fill: string): Promise<Picture> {
  const style = await page.addStyleTag({
    content: `[data-sweep] { -webkit-text-fill-color: ${fill} !important; }
      [data-sweep] > [aria-hidden] { display: none !important; }`,
  });
  const picture = await pictureOf(page, word);
  await style.evaluate((tag) => {
    tag.parentNode?.removeChild(tag);
  });
  return picture;
}

/** How many channels of two pictures of the word differ by more than a shade. */
function unlike(a: Picture, b: Picture): number {
  return a.data.filter((channel, index) => Math.abs(channel - (b.data[index] ?? 0)) > 8).length;
}

/**
 * How many of the word's pixels are the brand ground's white, the ink and the yellow, either side of
 * the line `reached` of the way across it: behind where the yellow is, ahead where it's yet to come.
 */
function inksOf({ width, data }: Picture, reached: number) {
  const behind = { white: 0, ink: 0, yellow: 0 };
  const ahead = { white: 0, ink: 0, yellow: 0 };
  const edge = reached * width;
  for (let index = 0; index < data.length; index += 4) {
    const x = (index / 4) % width;
    // The yellow's own rounded ends are left out, where the ground shows past its corners.
    const side =
      x > 2 * CLEAR && x < edge - CLEAR
        ? behind
        : x > edge + CLEAR && x < width - 2 * CLEAR
          ? ahead
          : undefined;
    if (side === undefined) continue;
    const [red = 0, green = 0, blue = 0] = data.slice(index, index + 3);
    if (Math.min(red, green, blue) > 200) side.white += 1;
    else if (Math.max(red, green, blue) < 70) side.ink += 1;
    else if (red > 200 && green > 180 && blue < 150) side.yellow += 1;
  }
  return { behind, ahead };
}

/**
 * Stops the page's clock for animations, so a moment starts only when the test moves it. Left to
 * run, the sweep is over 760 ms after the word is drawn, and a slow machine can get there before
 * the test holds it: the word then draws itself in ink, as once the sweep is done.
 */
async function stillAnimations(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Animation.enable');
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 });
}

/** Holds the word's sweep once the yellow is behind `share` of it; says how far it has reached. */
const holdAt = (word: Locator, share: number) =>
  word.evaluate((element, share) => {
    const reached = () => new DOMMatrix(getComputedStyle(element, '::before').transform).a;
    const animations = element.getAnimations({ subtree: true });
    for (const animation of animations) animation.pause();
    for (let step = 0; step <= 100; step += 1) {
      for (const animation of animations) {
        const timing = animation.effect?.getTiming();
        animation.currentTime = (timing?.delay ?? 0) + (Number(timing?.duration ?? 0) * step) / 100;
      }
      if (reached() >= share) break;
    }
    return reached();
  }, share);

for (const theme of ['light', 'dark'] as const) {
  test(`the word reads as the highlighter sweeps, each letter drawn once: ink on the yellow, white ahead, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    await stillAnimations(page);
    await openGallery(page, extensionId, theme);
    const word = page.getByRole('region', { name: 'moments' }).locator('[data-sweep]');

    // Before the yellow comes, the word is drawn as itself, once: a letter drawn twice is heavier.
    expect(await holdAt(word, 0)).toBe(0);
    const before = await pictureOf(page, word);
    expect(unlike(before, await plainly(page, word, 'currentcolor'))).toBeLessThan(50);

    // Half way across, the letters the yellow is behind are ink on it, and the rest still white.
    const reached = await holdAt(word, 0.5);
    expect(reached).toBeGreaterThanOrEqual(0.5);
    expect(reached).toBeLessThan(0.7);
    const halfway = inksOf(await pictureOf(page, word), reached);
    expect(halfway.behind.white, 'white letters on the yellow').toBe(0);
    expect(halfway.behind.ink, 'ink letters on the yellow').toBeGreaterThan(0);
    expect(halfway.behind.yellow).toBeGreaterThan(0);
    expect(halfway.ahead.white, 'white letters ahead of it').toBeGreaterThan(0);
    expect(halfway.ahead.yellow).toBe(0);

    // Once it's done, the word is ink on the yellow, as a highlighter that doesn't sweep draws it.
    await word.evaluate((element) => {
      for (const animation of element.getAnimations({ subtree: true })) animation.finish();
    });
    const done = await pictureOf(page, word);
    expect(unlike(done, await plainly(page, word, 'var(--on-highlighter)'))).toBeLessThan(50);
    expect(inksOf(done, 1).behind.white, 'white letters on the yellow').toBe(0);

    // With reduced motion, it's like that at once.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    expect(unlike(await pictureOf(page, word), done)).toBeLessThan(50);
  });
}

test('with forced colours, the sweeping word is plain text, drawn by itself', async ({
  page,
  extensionId,
}) => {
  // The system draws no highlighter then, and a copy kept in fillfree's ink could vanish on its ground.
  await page.emulateMedia({ forcedColors: 'active' });
  await openGallery(page, extensionId, 'light');
  const word = page.getByRole('region', { name: 'moments' }).locator('[data-sweep]');
  const fill = await word.evaluate((element) =>
    getComputedStyle(element).getPropertyValue('-webkit-text-fill-color'),
  );
  expect(fill).not.toBe('rgba(0, 0, 0, 0)');
  await expect(word.locator('[aria-hidden="true"]')).toBeHidden();
});

for (const theme of ['light', 'dark'] as const) {
  test(`the moments play once and settle, and reduced motion shows the end at once, ${theme}`, async ({
    page,
    extensionId,
  }) => {
    const moments = page.getByRole('region', { name: 'moments' });
    const running = () =>
      moments.evaluate(
        (section) =>
          section.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
      );
    // Where the highlighter stands behind its word: drawn in full is no scale at all.
    const sweep = () =>
      moments.locator('[data-sweep]').evaluate((word) => {
        const transform = getComputedStyle(word, '::before').transform;
        return transform === 'matrix(1, 0, 0, 1, 0, 0)' ? 'none' : transform;
      });

    await openGallery(page, extensionId, theme);
    expect(await running()).toBeGreaterThan(0);
    await expect.poll(running, { timeout: 3000 }).toBe(0);
    // The highlighter ends fully behind its word.
    expect(await sweep()).toBe('none');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(moments).toBeVisible();
    expect(await running()).toBe(0);
    expect(await sweep()).toBe('none');
  });
}
