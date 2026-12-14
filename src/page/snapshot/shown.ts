/*
 * Whether a person can see a control. A field hidden from people is never filled: it may be a
 * honeypot, set out of sight to catch bots, so filling it would flag the application.
 */

/** The element's parent, or its shadow root's host. */
function above(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** How far two boxes overlap, the lesser of across and down: under 2px, one hides the other. */
const overlap = (one: DOMRect, other: DOMRect) =>
  Math.min(
    Math.min(one.right, other.right) - Math.max(one.left, other.left),
    Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top),
  );

/** A length in px from a computed CSS value: a length as it is, a percentage of `size`. */
function lengthOf(value: string, size: number): number {
  const number = Number.parseFloat(value);
  if (Number.isNaN(number)) return 0;
  return value.endsWith('%') ? (number * size) / 100 : number;
}

/** Whether a `clip-path` shape leaves nothing of a box: under 2px across or down, or 4px² in all. */
function shapeLeavesNothing(kind: string, args: string, width: number, height: number): boolean {
  if (kind === 'inset') {
    const [top = '0', right = top, bottom = top, left = right] = (
      args.split(/\s+round\s+/)[0] ?? ''
    )
      .trim()
      .split(/\s+/);
    const across = width - lengthOf(left, width) - lengthOf(right, width);
    const down = height - lengthOf(top, height) - lengthOf(bottom, height);
    return across < 2 || down < 2;
  }
  if (kind === 'circle' || kind === 'ellipse') {
    // A keyword radius (closest-side…) always leaves something; a length under 1px leaves nothing.
    const radii = (args.split(/\s*\bat\b/)[0] ?? '').trim().split(/\s+/).filter(Boolean);
    const sizes = kind === 'circle' ? [Math.hypot(width, height) / Math.SQRT2] : [width, height];
    return radii.some(
      (radius, index) => /^[\d.]/.test(radius) && lengthOf(radius, sizes[index] ?? 0) < 1,
    );
  }
  // A polygon: its area, by the shoelace formula.
  const points = args
    .replace(/^(nonzero|evenodd),\s*/, '')
    .split(',')
    .map((point) => point.trim().split(/\s+/))
    .map(([x = '0', y = '0']) => [lengthOf(x, width), lengthOf(y, height)] as const);
  const twice = points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length] ?? [0, 0];
    return sum + x * nextY - nextX * y;
  }, 0);
  return Math.abs(twice) / 2 < 4;
}

/**
 * Whether a box's `clip` (on a box set out of the flow) or its `clip-path` leaves almost none of it,
 * so nothing in it can be seen: "rect(0 0 0 0)", "inset(50%)", "circle(0)", a polygon with no area.
 */
function clippedAway(element: Element): boolean {
  const style = getComputedStyle(element);
  const { width, height } = element.getBoundingClientRect();
  const clip = style.getPropertyValue('clip');
  if ((style.position === 'absolute' || style.position === 'fixed') && clip.startsWith('rect(')) {
    const [top = 'auto', right = 'auto', bottom = 'auto', left = 'auto'] = clip
      .slice(5, -1)
      .split(/,\s*|\s+/);
    const edge = (value: string, otherwise: number) =>
      value === 'auto' ? otherwise : lengthOf(value, 0);
    if (edge(right, width) - edge(left, 0) < 2 || edge(bottom, height) - edge(top, 0) < 2) {
      return true;
    }
  }
  const shape = /^(inset|circle|ellipse|polygon)\((.*)\)$/.exec(style.clipPath);
  return shape !== null && shapeLeavesNothing(shape[1] ?? '', shape[2] ?? '', width, height);
}

/** A colour's red, green and blue (0 to 255) and its opacity (0 to 1). */
interface Colour {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

/** A computed colour, where it's given as `rgb()` or `rgba()`, as a page's own colours are. */
function colourOf(value: string): Colour | undefined {
  const numbers = /^rgba?\(([^)]*)\)$/u
    .exec(value.trim())?.[1]
    ?.split(/[\s,/]+/u)
    .filter((part) => part !== '')
    .map(Number);
  if (numbers === undefined || numbers.length < 3 || numbers.some(Number.isNaN)) return undefined;
  const [red = 0, green = 0, blue = 0, alpha = 1] = numbers;
  return { red, green, blue, alpha };
}

/** How light a colour looks, from 0 for black to 1 for white (WCAG's relative luminance). */
function lightness({ red, green, blue }: Colour): number {
  const [r = 0, g = 0, b = 0] = [red, green, blue].map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Words in `ink` as drawn over `paint`: under 1.1 to 1 apart, no one reads them. */
function unreadableOn(ink: Colour, paint: Colour): boolean {
  const drawn = {
    red: ink.red * ink.alpha + paint.red * (1 - ink.alpha),
    green: ink.green * ink.alpha + paint.green * (1 - ink.alpha),
    blue: ink.blue * ink.alpha + paint.blue * (1 - ink.alpha),
    alpha: 1,
  };
  const [light = 0, dark = 0] = [lightness(drawn), lightness(paint)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05) < 1.1;
}

const WHITE: Colour = { red: 255, green: 255, blue: 255, alpha: 1 };

/**
 * Whether an element's own words are coloured as what's behind them, so no one sees them
 * (SPEC 2.4: hidden text never reaches a model): everything that draws them, their fill, an
 * outline and each shadow they cast, with no colour at all or within a hair of the first
 * background drawn behind them, their own or a box's above them, or the page's white where none
 * is. Where a picture or a gradient is behind them, or they're cut out of one
 * (`background-clip: text`), or the first background behind them is one that can't be weighed
 * here, or a colour drawing them is, they may well show, so they count as seen, as they do where a
 * dark page has drawn no background of its own. A box set behind them from elsewhere in the page
 * isn't known: the boxes they sit in are what's behind them here.
 */
export function colouredAway(element: Element): boolean {
  const style = getComputedStyle(element);
  const outlined = Number.parseFloat(style.getPropertyValue('-webkit-text-stroke-width')) > 0;
  // A computed shadow starts with its colour: `rgb(17, 17, 17) 0px 0px 2px, …`.
  const shadows = style.textShadow === 'none' ? [] : style.textShadow.split(/,(?![^(]*\))/u);
  const inks = [
    colourOf(style.getPropertyValue('-webkit-text-fill-color') || style.color),
    ...(outlined ? [colourOf(style.getPropertyValue('-webkit-text-stroke-color'))] : []),
    ...shadows.map((shadow) => colourOf(/^\s*[a-z-]+\([^)]*\)/u.exec(shadow)?.[0] ?? '')),
  ];
  const lostOn = (paint: Colour | undefined) =>
    inks.every(
      (ink) =>
        ink !== undefined &&
        (ink.alpha < 0.05 || (paint !== undefined && unreadableOn(ink, paint))),
    );
  for (let at: Element | null = element; at !== null; at = above(at)) {
    const behind = getComputedStyle(at);
    if (
      behind.backgroundClip === 'text' ||
      behind.getPropertyValue('-webkit-background-clip') === 'text'
    ) {
      return false;
    }
    if (behind.backgroundImage !== 'none') return lostOn(undefined);
    const paint = colourOf(behind.backgroundColor);
    // A box that draws no background shows what's behind it. One drawn in a colour that can't be
    // weighed here (`oklch()`, `lab()`), or that lets some through, can't be told.
    if (paint?.alpha === 0) continue;
    return lostOn(paint !== undefined && paint.alpha > 0.95 ? paint : undefined);
  }
  return lostOn(darkPage(element.ownerDocument) ? undefined : WHITE);
}

/**
 * Whether a page is drawn dark where it draws no background of its own: it asks for a dark scheme,
 * in its root's style or a `<meta name="color-scheme">`, and the person's is dark or it offers no
 * light one.
 */
function darkPage(page: Document): boolean {
  const styled = getComputedStyle(page.documentElement).colorScheme;
  const scheme = (
    styled === 'normal'
      ? (page.querySelector('meta[name="color-scheme" i]')?.getAttribute('content') ?? '')
      : styled
  )
    .toLowerCase()
    .split(/[\s,]+/u);
  const prefersDark = page.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches === true;
  return scheme.includes('dark') && (prefersDark || !scheme.includes('light'));
}

/** Inside something the page took out of reach: `inert`, or hidden from assistive technology. */
function outOfReach(element: Element): boolean {
  for (let at: Element | null = element; at !== null; at = above(at)) {
    if (at.hasAttribute('inert') || at.getAttribute('aria-hidden') === 'true') return true;
  }
  return false;
}

/** Drawn on the page: not `display: none` or `visibility: hidden`, itself or above. */
const drawn = (element: Element) =>
  element.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true });

/**
 * Seen: drawn, not see-through, at least 2px each way (a 1px box is the visually-hidden pattern),
 * not set off the page, not clipped to nothing (itself or by a box above it), and not cut out of
 * sight by a box above it that hides its overflow. In a box that scrolls, a person scrolls to it, so from there up it's that box
 * that must be seen; and the page itself scrolls, so its root and body don't cut anything.
 */
export function seen(element: Element): boolean {
  if (!drawn(element) || !element.checkVisibility({ checkOpacity: true, opacityProperty: true })) {
    return false;
  }
  let box = element.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return false;
  const view = element.ownerDocument.defaultView;
  if (box.right + (view?.scrollX ?? 0) <= 0 || box.bottom + (view?.scrollY ?? 0) <= 0) return false;
  if (clippedAway(element)) return false;
  const { body, documentElement } = element.ownerDocument;
  for (
    let at = above(element);
    at !== null && at !== body && at !== documentElement;
    at = above(at)
  ) {
    if (clippedAway(at)) return false;
    const { overflowX, overflowY } = getComputedStyle(at);
    const overflows = [overflowX, overflowY];
    if (overflows.some((value) => value === 'auto' || value === 'scroll')) {
      box = at.getBoundingClientRect();
    } else if (
      overflows.some((value) => value === 'hidden' || value === 'clip') &&
      overlap(box, at.getBoundingClientRect()) < 2
    ) {
      return false;
    }
  }
  return true;
}

/**
 * What a person can read of an element's words, or reach with a "See more": all of them where
 * it's drawn, not see-through, 2px or more each way, not set off the page, not clipped to nothing,
 * and not taken out of reach. Unlike `seen`, a box above that hides its overflow doesn't count: a
 * posting folded under "See more" is there to be read. An element laid out only through its
 * children (`display: contents`) is theirs to say. A box under 2px that lets its overflow show
 * (a wrapper of floats, or one set to no height) holds no words a person reads itself, but the
 * elements in it are theirs to say; one that hides its overflow hides them all. Words coloured as
 * what's behind them (`colouredAway`) aren't read, but the elements in it are each theirs to say.
 */
export function readingOf(element: Element): 'all' | 'inner' | 'none' {
  if (outOfReach(element) || !drawn(element)) return 'none';
  const style = getComputedStyle(element);
  if (style.display === 'contents') return 'all';
  if (!element.checkVisibility({ checkOpacity: true, opacityProperty: true })) return 'none';
  const box = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;
  if (box.right + (view?.scrollX ?? 0) <= 0 || box.bottom + (view?.scrollY ?? 0) <= 0) {
    return 'none';
  }
  if (clippedAway(element)) return 'none';
  // Words coloured as what's behind them go, and words in it with a colour of their own may show.
  if (box.width >= 2 && box.height >= 2) return colouredAway(element) ? 'inner' : 'all';
  return style.overflowX === 'visible' && style.overflowY === 'visible' ? 'inner' : 'none';
}

/**
 * A control a person acts on through something else they see: a checkbox or a radio button styled
 * through its label, a file input opened by the drop zone around it, a combo box's text field
 * inside the box drawn for it.
 */
function standIn(control: Element): Element[] {
  if (control instanceof HTMLInputElement) {
    const labels = [...(control.labels ?? [])];
    if (control.type === 'checkbox' || control.type === 'radio') return labels;
    if (control.type === 'file')
      return [...labels, ...(control.parentElement ? [control.parentElement] : [])];
  }
  if (control.getAttribute('role') === 'combobox' && control.parentElement)
    return [control.parentElement];
  return [];
}

/** Whether a person can see this control, or what stands in for it. */
export function shown(control: Element): boolean {
  if (outOfReach(control)) return false;
  return seen(control) || standIn(control).some((other) => !outOfReach(other) && seen(other));
}
