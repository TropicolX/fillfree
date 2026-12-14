import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { contrast } from './gallery';
import { settled } from './onboarding-steps';

/*
 * The accessibility checks the end-to-end specs share (SPEC 4.13 and section 5): axe's WCAG 2.2
 * A and AA rules, and the keyboard's walk through a page, where each stop draws a ring in the
 * focus colour that stands out from what's behind it and isn't hidden, and the walk leaves the
 * page at its end, caught nowhere.
 */

export const SCHEMES = ['light', 'dark'] as const;
/** Every rule axe has for WCAG 2.2 A and AA, whatever impact it gives them. */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

/**
 * What axe finds against WCAG 2.2 A and AA, a line for each place: rule, impact and where. Read
 * once nothing is moving, as even with reduced motion a menu fades in, and its words read halfway
 * through the fade are fainter than the menu's.
 *
 * Run in the page itself. Otherwise axe finishes in a blank tab of its own, and the side panel,
 * which reads whichever tab is showing, takes that for the person turning to another tab and
 * starts again. What it leaves out is frames from other sites, which fillfree's pages don't hold.
 */
export async function violations(page: Page): Promise<string[]> {
  await settled(page);
  const { violations: found } = await new AxeBuilder({ page })
    .withTags(WCAG)
    .setLegacyMode()
    .analyze();
  return found.flatMap(({ id, impact, nodes }) =>
    nodes.map(({ target }) => `${id} (${impact ?? 'no impact'}): ${target.join(' ')}`),
  );
}

interface Stop {
  /** What the keyboard is on: its tag, role and name. */
  readonly label: string;
  /** Where the walk has been here before: its first stop, or one after. */
  readonly again: 'first' | 'later' | null;
  /** The ring its Tab drew in the focus colour, on it, a wrapper, a part or beside it, if any. */
  readonly ring: { readonly colour: string; readonly behind: string } | null;
  /** Whether any of it can be seen: not wholly under something else. */
  readonly seen: boolean;
}

/**
 * Where the keyboard is after a Tab, read in the page; null once it has left the page. With
 * `start`, before the first Tab, it notes the rings already drawn instead, as a stop's ring is one
 * its Tab drew. Run in the page, so it's whole in itself.
 */
function readStop(start: boolean): Stop | null {
  const own = window as unknown as { walked?: Element[]; before?: Element[] };
  const probe = document.createElement('span');
  document.body.append(probe);
  const inRgb = (color: string) => {
    probe.style.color = '';
    probe.style.color = color;
    return getComputedStyle(probe).color;
  };
  // A ring is seen only on what's drawn: not on a visually hidden input, held in a 1px box that
  // clips it, whose label or a mark beside it draws the ring instead.
  const drawn = (node: Element) => {
    for (let up: Element | null = node; up !== null; up = up.parentElement) {
      const { width, height } = up.getBoundingClientRect();
      const style = getComputedStyle(up);
      const clips = up === node || style.overflow !== 'visible' || style.clipPath !== 'none';
      if (clips && (width <= 1 || height <= 1)) return false;
    }
    return true;
  };
  /** Every ring in the focus colour drawn on the page. */
  const rings = () =>
    Array.from(document.querySelectorAll('*')).filter((node) => {
      const style = getComputedStyle(node);
      return (
        style.outlineStyle !== 'none' &&
        Number.parseFloat(style.outlineWidth) >= 2 &&
        style.outlineColor === inRgb(style.getPropertyValue('--focus').trim()) &&
        drawn(node)
      );
    });
  try {
    if (start) {
      own.walked = [];
      own.before = rings();
      return null;
    }
    const at = document.activeElement;
    if (!(at instanceof HTMLElement) || at === document.body) return null;
    const name = (at.getAttribute('aria-label') ?? at.textContent).trim().slice(0, 60);
    const role = at.getAttribute('role');
    const label = `${at.tagName.toLowerCase()}${role === null ? '' : `[${role}]`} “${name}”`;
    own.walked ??= [];
    const before = own.walked.indexOf(at);
    if (before >= 0) {
      return { label, again: before === 0 ? 'first' : 'later', ring: null, seen: true };
    }
    own.walked.push(at);
    const already = own.before ?? [];
    const drawnNow = rings().filter((node) => !already.includes(node));
    // Its ring: on it, a wrapper or a part of it where there's one, else the mark beside it.
    const ring =
      drawnNow.find((node) => node === at || node.contains(at) || at.contains(node)) ?? drawnNow[0];

    const channels = (color: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/gu) ?? []).map(Number);
      return { r, g, b, a };
    };
    let colours: Stop['ring'] = null;
    if (ring !== undefined) {
      const style = getComputedStyle(ring);
      // An outline drawn outside the element sits on what's behind the element; one drawn
      // inside, on the element itself. Fills seen through are laid over what's under them.
      const inside = Number.parseFloat(style.outlineOffset) < 0;
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      for (
        let under = inside ? ring : ring.parentElement;
        under !== null;
        under = under.parentElement
      ) {
        const fill = channels(getComputedStyle(under).backgroundColor);
        if (fill.a > 0) layers.push(fill);
        if (fill.a >= 1) break;
      }
      const { r, g, b } = layers.reduceRight(
        (below, layer) => ({
          r: layer.r * layer.a + below.r * (1 - layer.a),
          g: layer.g * layer.a + below.g * (1 - layer.a),
          b: layer.b * layer.a + below.b * (1 - layer.a),
          a: 1,
        }),
        { r: 255, g: 255, b: 255, a: 1 },
      );
      colours = {
        colour: style.outlineColor,
        behind: `rgb(${String(r)}, ${String(g)}, ${String(b)})`,
      };
    }

    // Seen where a point inside it is on it, a part of it, or what holds it, not on something
    // over it.
    const box = (ring ?? at).getBoundingClientRect();
    const points = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
    ] as const;
    const seen = points.some(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return (
        hit !== null &&
        (hit === at || at.contains(hit) || hit.contains(at) || (ring?.contains(hit) ?? false))
      );
    });
    return { label, again: null, ring: colours, seen };
  } finally {
    probe.remove();
  }
}

/** Tabs through the page from its top until the keyboard leaves it or comes round again. */
async function walk(page: Page): Promise<{ stops: Stop[]; ended: string }> {
  // From the top, wherever the page left the keyboard: a mark at the body's start takes it and
  // goes, so the first Tab finds the page's first stop.
  await page.evaluate(() => {
    const top = document.createElement('span');
    top.tabIndex = -1;
    document.body.prepend(top);
    top.focus({ preventScroll: true });
    top.remove();
  });
  // A ring drawn from the page's own state, as react-aria's are, goes when React next renders,
  // after the call that moved the keyboard: read in that call, it was taken as already drawn.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  await page.evaluate(readStop, true);
  const stops: Stop[] = [];
  while (stops.length < 300) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(readStop, false);
    if (stop === null) return { stops, ended: 'left the page' };
    if (stop.again === 'first') return { stops, ended: 'came round to its first stop' };
    if (stop.again === 'later') return { stops, ended: `caught, back at ${stop.label}` };
    stops.push(stop);
  }
  return { stops, ended: 'still going after 300 stops' };
}

/**
 * Walks the page by keyboard, and expects every stop ringed, at 3:1 or more, not hidden, more
 * than `moreThan` of them, and the walk to leave the page at its end. Each is a soft expectation,
 * so one walk names every stop that falls short.
 */
export async function expectKeyboardWalk(page: Page, where: string, moreThan: number) {
  const { stops, ended } = await walk(page);
  expect.soft(ended, where).toMatch(/^(left the page|came round to its first stop)$/u);
  expect.soft(stops.length, where).toBeGreaterThan(moreThan);
  const unringed = stops.filter(({ ring }) => ring === null).map(({ label }) => label);
  expect.soft(unringed, `${where}: no ring`).toEqual([]);
  const faint = stops.flatMap(({ label, ring }) => {
    const ratio = ring === null ? Infinity : contrast(ring.colour, ring.behind);
    return ratio < 3 ? [`${label} ${ratio.toFixed(2)}:1`] : [];
  });
  // WCAG 2.2's 1.4.11: 3:1 for what shows a control's state.
  expect.soft(faint, `${where}: ring under 3:1`).toEqual([]);
  const hidden = stops.filter(({ seen }) => !seen).map(({ label }) => label);
  expect.soft(hidden, `${where}: hidden`).toEqual([]);
}
