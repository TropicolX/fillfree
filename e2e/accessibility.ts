import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { contrast } from './gallery';
import { settled } from './onboarding-steps';

/*
 * The accessibility checks the end-to-end specs share (SPEC 4.13 and section 5): axe's WCAG 2.2
 * A and AA rules, and the keyboard's walk through a page, where each stop draws a ring in the
 * focus colour, or for a link its words highlighted (DESIGN.md section 6), that stands out from
 * what's behind it and isn't hidden, and the walk leaves the page at its end, caught nowhere.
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
 * A text whose contrast axe can't tell is measured from what's drawn (`measured`).
 */
export async function violations(page: Page): Promise<string[]> {
  await settled(page);
  const { violations: found, incomplete } = await new AxeBuilder({ page })
    .withTags(WCAG)
    .setLegacyMode()
    .analyze();
  const lines = found.flatMap(({ id, impact, nodes }) =>
    nodes.map(({ target }) => `${id} (${impact ?? 'no impact'}): ${target.join(' ')}`),
  );
  for (const { id, nodes } of incomplete) {
    if (id !== 'color-contrast') continue;
    for (const { target } of nodes) {
      const [selector] = target;
      const failure =
        target.length === 1 && typeof selector === 'string'
          ? await measured(page, selector)
          : `color-contrast (measured): ${target.join(' ')} is in a frame or a shadow root`;
      if (failure !== null) lines.push(failure);
    }
  }
  return lines;
}

/**
 * Waits, after a scroll, for what it set off to rest: a few frames for its listeners and observers
 * to answer, then each transition or animation that ends, to its end.
 */
async function rested(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let frame = 0; frame < 3; frame += 1) {
      await new Promise((next) => requestAnimationFrame(next));
    }
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

/**
 * Where axe can't tell a text's contrast, as where its ground is drawn by a pseudo-element, its
 * words have a shadow, its letters are copies drawn by a pseudo-element, or something is laid
 * over it: measured from what's drawn, against WCAG 2.2's 1.4.3 (4.5:1, or 3:1 for text of 24px,
 * or bold of 18.66px). The place its words are is taken as it is, and again with their fill made
 * clear (only that, so a disc or a line drawn in the text's colour stays), so the pixels that
 * changed are its letters and what was under them is their ground. Letters are held against each
 * ground under a twentieth of them or more, by the contrast of their pixels at the 90th
 * percentile: the solid middles of the strokes, not the edges smoothed into the ground. Text
 * under something else isn't seen, so it's left, as is SVG text: fillfree's is the pages of a
 * document, which `src/documents/templates.test.ts` holds to the bar word by word, and its brand's
 * drawings. Says what fell short, or null.
 */
async function measured(page: Page, selector: string): Promise<string | null> {
  // Brought into view, then left to rest: what the scroll sets off, as a pinned footer's fade
  // leaving once the end is in sight, is measured where it ends, not on its way.
  const there = await page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!(element instanceof HTMLElement)) return false;
    element.scrollIntoView({ block: 'center' });
    return true;
  }, selector);
  if (!there) return null;
  await rested(page);
  const box = await page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!(element instanceof HTMLElement)) return null;
    // Text under something solid, as a checked disc over a step's number, isn't seen: from the
    // top down at its middle, what's clear is looked through, and the first thing with a solid
    // ground that isn't what holds the text covers it. Everything is hit for the look, as what
    // takes no clicks (`pointer-events: none`) is drawn all the same, and put back at once.
    const letters = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, (node) =>
      (node.textContent ?? '').trim() === '' ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT,
    );
    const first = letters.nextNode();
    if (first !== null) {
      const words = document.createRange();
      words.selectNodeContents(first);
      const middle = words.getBoundingClientRect();
      const hittable = document.createElement('style');
      hittable.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
      document.head.append(hittable);
      const stack = document.elementsFromPoint(
        middle.left + middle.width / 2,
        middle.top + middle.height / 2,
      );
      hittable.remove();
      // Nor is text its line clips away, as the dot before a part that starts a line is.
      const isCut = (on: Element | null): boolean =>
        on !== null &&
        on !== element.ownerDocument.body &&
        (getComputedStyle(on).clipPath.startsWith('inset(') || isCut(on.parentElement));
      if (!stack.includes(element) && isCut(element)) return null;
      for (const on of stack) {
        if (on.contains(first)) break;
        const [, , , alpha = '1'] = getComputedStyle(on).backgroundColor.match(/[\d.]+/gu) ?? [];
        if (Number(alpha) >= 1) return null;
      }
    }
    const lines: DOMRect[] = [];
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
      if ((node.textContent ?? '').trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      lines.push(...Array.from(range.getClientRects()));
    }
    // Where every line of it is drawn straight on one solid ground that holds it, with nothing
    // between, nothing fading or blending it and nothing drawn over its letters, its contrast is
    // its colours' (WCAG's own measure), as axe finds it when it can. Axe gives up where the
    // lines of one text lie over different things under that ground, as a footer's pinned over a
    // list, and the pixels of small letters, smoothed into their ground, would understate it.
    const plain = ((): { text: string; ground: string } | null => {
      const style = getComputedStyle(element);
      const [, , , textAlpha = '1'] = style.color.match(/[\d.]+/gu) ?? [];
      if (Number(textAlpha) < 1 || style.textShadow !== 'none') return null;
      if (style.getPropertyValue('-webkit-text-fill-color') !== style.color) return null;
      const drawn = (on: Element) =>
        ['::before', '::after'].some((part) => {
          const { content } = getComputedStyle(on, part);
          return content !== 'none' && content !== 'normal';
        });
      // Everything is hit for the look, as above: a ground or a layer that takes no clicks is
      // drawn all the same.
      const hittable = document.createElement('style');
      hittable.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
      document.head.append(hittable);
      const stacks = lines.map((line) =>
        document.elementsFromPoint(line.left + line.width / 2, line.top + line.height / 2),
      );
      hittable.remove();
      let ground: Element | undefined;
      for (const stack of stacks) {
        const under = stack.find((on) => {
          const [, , , alpha = '1'] = getComputedStyle(on).backgroundColor.match(/[\d.]+/gu) ?? [];
          return Number(alpha) > 0 || getComputedStyle(on).backgroundImage !== 'none';
        });
        if (!under?.contains(element)) return null;
        // Only the text, its own parts and what holds it, inside its ground, lie over that
        // ground, and none of them draws anything of its own there. A pseudo-element is found as
        // the element it belongs to, so a layer drawn by what holds the ground shows as that.
        const between = stack.slice(0, stack.indexOf(under));
        if (
          between.some(
            (on) =>
              (!on.contains(element) && !element.contains(on)) || on.contains(under) || drawn(on),
          )
        ) {
          return null;
        }
        if (ground !== undefined && under !== ground) return null;
        ground = under;
      }
      if (ground === undefined) return null;
      const [, , , groundAlpha = '1'] =
        getComputedStyle(ground).backgroundColor.match(/[\d.]+/gu) ?? [];
      if (Number(groundAlpha) < 1 || getComputedStyle(ground).backgroundImage !== 'none') {
        return null;
      }
      // Nothing fades, filters or blends it, its ground included, anywhere up the page; nothing
      // draws over its letters or its ground up to that ground.
      let past = false;
      for (let on: Element | null = element; on !== null; on = on.parentElement) {
        const own = getComputedStyle(on);
        if (Number(own.opacity) < 1 || own.filter !== 'none' || own.mixBlendMode !== 'normal') {
          return null;
        }
        if (!past && drawn(on)) return null;
        if (on === ground) past = true;
      }
      return { text: style.color, ground: getComputedStyle(ground).backgroundColor };
    })();
    // Where its words are, within it: the round corners of a small ground can be drawn a little
    // differently once the letters on it are clear, and beside a letter or two they'd count.
    const own = element.getBoundingClientRect();
    const within = lines.length === 0 ? [own] : lines;
    const x = Math.max(0, Math.floor(Math.max(own.left, Math.min(...within.map((at) => at.left)))));
    const y = Math.max(0, Math.floor(Math.max(own.top, Math.min(...within.map((at) => at.top)))));
    const right = Math.min(own.right, Math.max(...within.map((at) => at.right)));
    const bottom = Math.min(own.bottom, Math.max(...within.map((at) => at.bottom)));
    const style = getComputedStyle(element);
    const size = Number.parseFloat(style.fontSize);
    return {
      x,
      y,
      width: Math.min(window.innerWidth, Math.ceil(right) + 1) - x,
      height: Math.min(window.innerHeight, Math.ceil(bottom) + 1) - y,
      large: size >= 24 || (Number(style.fontWeight) >= 700 && size >= 18.66),
      plain,
    };
  }, selector);
  if (box === null) return null;
  const { large, plain, ...clip } = box;
  if (plain !== null) {
    const ratio = contrast(plain.text, plain.ground);
    const bar = large ? 3 : 4.5;
    return ratio >= bar
      ? null
      : `color-contrast (measured): ${selector} ${ratio.toFixed(2)}:1 on ${plain.ground}, needs ${String(bar)}:1`;
  }
  const nothing = `color-contrast (measured): ${selector} has nothing drawn to measure`;
  if (clip.width <= 0 || clip.height <= 0) return nothing;
  const drawn = await page.screenshot({ clip });
  await page.evaluate((target) => {
    const clear = document.createElement('style');
    clear.dataset['measuring'] = '';
    const parts = ['', ' *'].flatMap((under) =>
      ['', '::before', '::after'].map((part) => `[data-measuring]${under}${part}`),
    );
    clear.textContent = `${parts.join(', ')} {
      -webkit-text-fill-color: transparent !important;
      text-shadow: none !important;
    }`;
    document.head.append(clear);
    document.querySelector(target)?.setAttribute('data-measuring', '');
  }, selector);
  const ground = await page.screenshot({ clip });
  await page.evaluate((target) => {
    document.querySelector(target)?.removeAttribute('data-measuring');
    document.querySelector('style[data-measuring]')?.remove();
  }, selector);
  const { letters, ratio, under } = await page.evaluate(againstTheirGround, [
    drawn.toString('base64'),
    ground.toString('base64'),
  ] as const);
  if (letters === 0) return nothing;
  const bar = large ? 3 : 4.5;
  return ratio >= bar
    ? null
    : `color-contrast (measured): ${selector} ${ratio.toFixed(2)}:1 on ${under}, needs ${String(bar)}:1`;
}

/**
 * How a text's letters stand out from their ground, from two pictures of its box: as drawn, and
 * with the letters clear. Each pixel that changed is a letter's, and its contrast with the same
 * pixel clear is how far it stands out there. Run in the page, so it's whole in itself.
 */
async function againstTheirGround(
  pictures: readonly [string, string],
): Promise<{ letters: number; ratio: number; under: string }> {
  const pixels = async (base64: string) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context?.drawImage(bitmap, 0, 0);
    return context?.getImageData(0, 0, bitmap.width, bitmap.height).data ?? [];
  };
  const [withLetters = [], without = []] = await Promise.all(pictures.map(pixels));
  const linear = (value = 0) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (from: ArrayLike<number>, at: number) =>
    0.2126 * linear(from[at]) + 0.7152 * linear(from[at + 1]) + 0.0722 * linear(from[at + 2]);
  const grounds = new Map<string, number[]>();
  let letters = 0;
  for (let at = 0; at < withLetters.length; at += 4) {
    if ([0, 1, 2].every((channel) => withLetters[at + channel] === without[at + channel])) continue;
    letters += 1;
    const [high = 0, low = 0] = [luminance(withLetters, at), luminance(without, at)].sort(
      (one, other) => other - one,
    );
    const key = `rgb(${String(without[at])}, ${String(without[at + 1])}, ${String(without[at + 2])})`;
    const ratios = grounds.get(key) ?? [];
    ratios.push((high + 0.05) / (low + 0.05));
    grounds.set(key, ratios);
  }
  // A ground that changes across the letters, as a gradient, has no colour under a twentieth of
  // them: they're taken together then.
  const held = [...grounds].filter(([, ratios]) => ratios.length >= letters / 20);
  const groups = held.length > 0 ? held : [['mixed', [...grounds.values()].flat()] as const];
  const [lowest] = groups
    .map(([under, ratios]) => {
      const sorted = [...ratios].sort((one, other) => one - other);
      return { under, ratio: sorted[Math.floor(sorted.length * 0.9)] ?? 0 };
    })
    .sort((one, other) => one.ratio - other.ratio);
  return { letters, ratio: lowest?.ratio ?? 0, under: lowest?.under ?? '' };
}

interface Stop {
  /** What the keyboard is on: its tag, role and name. */
  readonly label: string;
  /**
   * Where the walk has been here before: its first stop, or one after, or the stop just before,
   * Tab moving through the parts of one field, as a date's month, day and year.
   */
  readonly again: 'first' | 'later' | 'within' | null;
  /**
   * The ring its Tab drew in the focus colour, on it, a wrapper, a part or beside it, or for a
   * link its words highlighted, if any: the ring's colour, or the highlight's fill and the ink bar
   * under it, and what they're drawn on.
   */
  readonly ring: { readonly colours: readonly string[]; readonly behind: string } | null;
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
  /** A link's words highlighted, on it or its words' part: the highlighter, with the ink bar. */
  const highlighted = (at: HTMLElement) =>
    [at, ...at.querySelectorAll('[data-words]')].find((node) => {
      const style = getComputedStyle(node);
      const token = (name: string) => inRgb(style.getPropertyValue(name).trim());
      return (
        style.backgroundColor === token('--highlighter') &&
        style.boxShadow.includes(token('--on-highlighter')) &&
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
    if (
      before >= 0 &&
      before === own.walked.length - 1 &&
      at instanceof HTMLInputElement &&
      /^(?:date|time|datetime-local|month|week)$/u.test(at.type)
    ) {
      return { label, again: 'within', ring: null, seen: true };
    }
    if (before >= 0) {
      return { label, again: before === 0 ? 'first' : 'later', ring: null, seen: true };
    }
    own.walked.push(at);
    const already = own.before ?? [];
    const drawnNow = rings().filter((node) => !already.includes(node));
    // Its ring: on it, a wrapper or a part of it where there's one, else its words highlighted,
    // else the mark beside it.
    const onIt = drawnNow.find((node) => node === at || node.contains(at) || at.contains(node));
    const lit = onIt === undefined ? highlighted(at) : undefined;
    const ring = onIt ?? lit ?? drawnNow[0];

    const channels = (color: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/gu) ?? []).map(Number);
      return { r, g, b, a };
    };
    let colours: Stop['ring'] = null;
    if (ring !== undefined) {
      const style = getComputedStyle(ring);
      // An outline drawn outside the element sits on what's behind the element; one drawn
      // inside, on the element itself; a highlight, on what's behind it. Fills seen through are
      // laid over what's under them.
      const inside = ring !== lit && Number.parseFloat(style.outlineOffset) < 0;
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      // A card whose foot moves draws its ground behind what it holds, over its own fill: its
      // `::before`, as wide and as tall as it is.
      const behindIt = (card: Element) => {
        const { content, zIndex, inset, backgroundColor } = getComputedStyle(card, '::before');
        return content !== 'none' && zIndex === '-1' && inset === '0px' ? [backgroundColor] : [];
      };
      for (
        let under = inside ? ring : ring.parentElement;
        under !== null && (layers.at(-1)?.a ?? 0) < 1;
        under = under.parentElement
      ) {
        const fills = [...behindIt(under), getComputedStyle(under).backgroundColor].map(channels);
        const solid = fills.findIndex(({ a }) => a >= 1);
        layers.push(...fills.slice(0, solid < 0 ? undefined : solid + 1).filter(({ a }) => a > 0));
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
        colours:
          ring === lit
            ? [style.backgroundColor, inRgb(style.getPropertyValue('--on-highlighter').trim())]
            : [style.outlineColor],
        behind: `rgb(${String(r)}, ${String(g)}, ${String(b)})`,
      };
    }

    // Seen where, at a point inside it, what's over it is clear: from the top down, it, a part
    // of it or what holds it comes before anything with a solid ground. Everything is hit for the
    // look, as what takes no clicks (`pointer-events: none`) is drawn all the same.
    const box = (ring ?? at).getBoundingClientRect();
    const points = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
    ] as const;
    const hittable = document.createElement('style');
    hittable.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
    document.head.append(hittable);
    const stacks = points.map(([x, y]) => document.elementsFromPoint(x, y));
    hittable.remove();
    const seen = stacks.some((stack) => {
      for (const hit of stack) {
        if (hit === at || at.contains(hit) || hit.contains(at) || (ring?.contains(hit) ?? false)) {
          return true;
        }
        if (channels(getComputedStyle(hit).backgroundColor).a >= 1) return false;
      }
      return false;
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
  // Tabs taken through one field's parts: a date's three, a date and time's six at most.
  let within = 0;
  while (stops.length < 300) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(readStop, false);
    if (stop === null) return { stops, ended: 'left the page' };
    if (stop.again === 'first') return { stops, ended: 'came round to its first stop' };
    if (stop.again === 'later') return { stops, ended: `caught, back at ${stop.label}` };
    if (stop.again === 'within') {
      within += 1;
      if (within > 6) return { stops, ended: `caught, in ${stop.label}` };
      continue;
    }
    within = 0;
    stops.push(stop);
  }
  return { stops, ended: 'still going after 300 stops' };
}

/**
 * Walks the page by keyboard, and expects every stop ringed, or a link highlighted, at 3:1 or
 * more, not hidden, more than `moreThan` of them, and the walk to leave the page at its end. Each
 * is a soft expectation, so one walk names every stop that falls short.
 */
export async function expectKeyboardWalk(page: Page, where: string, moreThan: number) {
  const { stops, ended } = await walk(page);
  expect.soft(ended, where).toMatch(/^(left the page|came round to its first stop)$/u);
  expect.soft(stops.length, where).toBeGreaterThan(moreThan);
  const unringed = stops.filter(({ ring }) => ring === null).map(({ label }) => label);
  expect.soft(unringed, `${where}: no ring`).toEqual([]);
  // A highlight stands out by its fill or its ink bar, whichever is further from what's behind.
  const faint = stops.flatMap(({ label, ring }) => {
    const ratio =
      ring === null
        ? Infinity
        : Math.max(...ring.colours.map((colour) => contrast(colour, ring.behind)));
    return ratio < 3 ? [`${label} ${ratio.toFixed(2)}:1`] : [];
  });
  // WCAG 2.2's 1.4.11: 3:1 for what shows a control's state.
  expect.soft(faint, `${where}: ring under 3:1`).toEqual([]);
  const hidden = stops.filter(({ seen }) => !seen).map(({ label }) => label);
  expect.soft(hidden, `${where}: hidden`).toEqual([]);
}
