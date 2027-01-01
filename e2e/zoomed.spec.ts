import { CALENDARS, fillDashboard, openPage, SCREENS } from './dashboard-content';
import { expect, test } from './fixtures';

/*
 * The dashboard at 200% zoom (WCAG 1.4.4 and 1.4.10): a 1280 and a 1024 wide window, each then half
 * as wide to what's in it. Nothing goes past the window's side, and nothing's cut off.
 */

test.use({ grantedSites: [`${CALENDARS}/*`] });

for (const [width, height] of [
  [640, 450],
  [512, 384],
] as const) {
  test(`every page fits a window ${String(width)} wide, as one twice that is at 200%`, async ({
    context,
    page,
    extensionId,
  }) => {
    test.slow();
    await fillDashboard(page, context, extensionId);
    await page.setViewportSize({ width, height });
    for (const { name, route, part } of SCREENS) {
      await openPage(page, extensionId, route, true, part);
      const past = await page.evaluate(() => {
        const root = document.documentElement;
        /** The nearest round `element` that cuts or scrolls what's past its side. */
        const holderOf = (element: Element): Element | null => {
          const { parentElement: round } = element;
          if (round === null || round === root || round === document.body) return null;
          return getComputedStyle(round).overflowX === 'visible' ? holderOf(round) : round;
        };
        const cut = [...document.querySelectorAll('nav *, main *')].filter((element) => {
          const box = element.getBoundingClientRect();
          // What's only read out is a pixel wide, and what's in it isn't seen.
          if (box.width <= 1 || box.height <= 1 || element.closest('svg, select') !== null) {
            return false;
          }
          const holder = holderOf(element);
          if (holder === null) return box.right > innerWidth + 1 || box.left < -1;
          const style = getComputedStyle(holder);
          const held = holder.getBoundingClientRect();
          // A scroll brings it in, and an ellipsis says there's more of it.
          if (/auto|scroll/.test(style.overflowX) || style.textOverflow === 'ellipsis')
            return false;
          return held.width > 1 && (box.right > held.right + 1 || box.left < held.left - 1);
        });
        return {
          sideways: root.scrollWidth - root.clientWidth,
          cut: cut.map((element) => `${element.tagName}: ${element.textContent.slice(0, 40)}`),
        };
      });
      expect([name, past]).toEqual([name, { sideways: 0, cut: [] }]);
    }
  });
}
