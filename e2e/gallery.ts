import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';

const GALLERY = process.env['GALLERY_DIR'];

/**
 * Where pictures of fillfree's marks on a job's page go, when asked for: a folder of their own,
 * or the galleries' (`pnpm gallery`), in its "page" folder.
 */
export const MARKS_FOLDER =
  process.env['MARKS_SCREENSHOTS'] ?? (GALLERY === undefined ? undefined : join(GALLERY, 'page'));

/** Opens the component gallery (src/entrypoints/gallery) in one theme, fonts loaded. */
export async function openGallery(page: Page, extensionId: string, theme: 'light' | 'dark') {
  await page.goto(`chrome-extension://${extensionId}/gallery.html?theme=${theme}`);
  await page.evaluate(() => document.fonts.ready);
}

/** WCAG contrast of two computed `rgb(...)` colours. */
export function contrast(a: string, b: string): number {
  const luminance = (rgb: string) => {
    const [r = 0, g = 0, b = 0] = (rgb.match(/[\d.]+/g) ?? []).map(Number).map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/**
 * What spills: every element inside `root` that pokes out of it, or whose content is wider than
 * itself (whether that shows or is cut off). Text kept only for screen readers (a 1px box) is left out.
 *
 * `sideways` names a part that scrolls sideways on purpose (the Applications board). Its scroll is
 * wider inside, what's in it is cut off there to be scrolled to, and it may run over its parents'
 * padding to the panel's edges: none of that spills. The scroll itself still mustn't poke out of
 * `root`, its parents are let off only as far as it runs past them, and what's in it still
 * mustn't be wider inside than itself. Where all of it fits it scrolls nothing, only cutting at its
 * sides: it runs over the same, and then it mustn't be wider inside than itself either.
 */
export async function spills(root: Locator, sideways?: Locator): Promise<string[]> {
  const holder = sideways === undefined ? null : await sideways.elementHandle();
  return root.evaluate((container, part) => {
    const edge = container.getBoundingClientRect();
    const within = part === null ? [] : [part, ...part.querySelectorAll('*')];
    const having = (...ways: string[]) =>
      within.filter((each) => ways.includes(getComputedStyle(each).overflowX));
    const scrolls = having('auto', 'scroll');
    const cuts = having('auto', 'scroll', 'clip');
    // How far those in an element run past its padding's right edge.
    const runOver = (element: Element) => {
      const { left } = element.getBoundingClientRect();
      const inner = left + element.clientLeft + element.clientWidth;
      const past = cuts
        .filter((each) => each !== element && element.contains(each))
        .map((each) => each.getBoundingClientRect().right - inner);
      return Math.max(0, ...past);
    };
    const found: string[] = [];
    for (const element of container.querySelectorAll('*')) {
      const box = element.getBoundingClientRect();
      if (box.width <= 1 && box.height <= 1) continue;
      // Inside a scroll it's cut off at the scroll's edge, there to be scrolled to.
      const scrolled = scrolls.some((each) => each !== element && each.contains(element));
      const outside =
        !scrolled &&
        (box.left < edge.left - 0.5 ||
          box.right > edge.right + 0.5 ||
          box.top < edge.top - 0.5 ||
          box.bottom > edge.bottom + 0.5);
      const wider =
        !scrolls.includes(element) &&
        element.scrollWidth > element.clientWidth + runOver(element) + 1;
      if (outside || wider) {
        found.push(`${element.tagName}: ${element.textContent.slice(0, 30)}`);
      }
    }
    return found;
  }, holder);
}

/** The gallery's line that reports which button was pressed ("pressed: stop"). */
export function pressed(page: Page): Locator {
  return page.getByRole('status').filter({ hasText: /^pressed:/ });
}

/**
 * Centres an element and lets the scroll's event land (two frames). Overlays close when the page
 * scrolls, as they should, so a test opens one only once the page is still.
 */
export async function settleInView(target: Locator): Promise<void> {
  await target.evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
  });
  await target
    .page()
    .evaluate(
      () => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))),
    );
}
