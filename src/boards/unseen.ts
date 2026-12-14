/*
 * What a page wouldn't show, as far as a posting's markup alone can say (SPEC 2.4: hidden text
 * never reaches a model). No layout is done, so this errs towards leaving words out: the ways of
 * hiding are read in every unit, and a value only a page could work out (`var()`, `calc()`) on a
 * property read here, or a property a posting's words aren't known to use, hides whatever it's on
 * (287 public postings measured on 2026-12-04 used neither), as does a length of a screen and more
 * on any property. The ways company sites lay out, scroll and draw their words are known too, as
 * none can hide words alone (18 sites measured the same day). What
 * adds up down the tree (text's size, zoom, opacity, and moves: margins, padding, borders, raised
 * and lowered lines, placing) and what's inherited (colour, spacing, indent, and the line's height,
 * which sets words down in it) is carried from each element to those in it, so a value split over
 * nested elements adds up as a page would. Words coloured as what's behind them are told apart
 * where the markup gives both colours: the page they're shown on draws its own background, so
 * words with no box of the markup's behind them, or a picture there, or a shadow that shows, are
 * read as seen. Words covered by something else aren't told apart.
 */

/** Elements never shown as words: code, a document's own parts, fallbacks, drawings, formulas. */
const UNSHOWN = new Set([
  'script',
  'style',
  'noscript',
  'title',
  'iframe',
  'object',
  'canvas',
  'video',
  'audio',
  'datalist',
  'select',
  'rp',
  'svg',
  'math',
]);

/**
 * Ways of laying out, scrolling and drawing words that can't hide them alone, which company sites
 * put on the boxes holding all their words: on 4 of the 18 measured, one of these, or a value
 * worked out later in one, kept every word out. None of them is read below.
 */
const LAID_OUT = [
  '-webkit-font-smoothing|-moz-osx-font-smoothing', // Firefox lists the first as the second
  'text-size-adjust', // Chromium lists `-webkit-text-size-adjust` as this
  'flex-(?:direction|wrap|flow)',
  '(?:align|justify|place)-(?:items|content|self)',
  'transition(?:-.*)?',
  'scroll-(?:behavior|margin(?:-.*)?|padding(?:-.*)?)',
  'scrollbar-(?:color|width|gutter)',
  '-webkit-tap-highlight-color',
  'isolation',
  'line-break',
  'object-(?:fit|position)',
];

/**
 * The properties a posting's words are known to use, and those read below. Any other, left at
 * anything but its default, is taken as hiding: transforms, filters, clipping, masks and blending
 * among them, and any way of hiding not thought of here (the 287 measured postings used 19
 * properties, all of them here). Shorthands are read as the longhands they set.
 */
const KNOWN_NAMES = [
  'font(?:-(?!size-adjust).*)?', // `font-size-adjust: 0` shrinks text to nothing
  'color',
  '-webkit-text-fill-color',
  'opacity',
  'zoom',
  'display',
  'visibility',
  'content-visibility',
  'position',
  'left|top|right|bottom|inset(?:-.*)?',
  '(?:min-|max-)?(?:width|height|inline-size|block-size)',
  'overflow(?:-.*)?',
  'margin(?:-.*)?',
  'padding(?:-.*)?',
  'border(?:-.*)?',
  'outline(?:-.*)?',
  'background(?:-.*)?',
  'box-(?:sizing|shadow)',
  'text-(?:align(?:-last)?|decoration(?:-.*)?|transform|indent|shadow|underline-.*|wrap(?:-.*)?|overflow|rendering|justify)',
  '(?:letter|word)-spacing',
  'line-height',
  'white-space(?:-.*)?',
  'word-(?:break|wrap)',
  'overflow-wrap',
  'hyphens',
  'vertical-align',
  // Firefox keeps `vertical-align` as these three, and reads it whole by its name.
  'alignment-baseline|baseline-shift|baseline-source',
  'list-style(?:-.*)?',
  'float|clear',
  'direction|unicode-bidi',
  'tab-size',
  'cursor',
  '(?:page-)?break-.*|orphans|widows',
  // Chromium keeps `border-spacing` as these two.
  'table-layout|border-collapse|-webkit-border-(?:horizontal|vertical)-spacing|caption-side|empty-cells',
  '--.*',
  ...LAID_OUT,
];
const KNOWN = new RegExp(`^(?:${KNOWN_NAMES.join('|')})$`);
/**
 * The properties whose value nothing below reads, so a value only a page could work out in one
 * can't hide words: custom properties, a font's family, the pointer, the background, and the ways
 * of laying out (`LAID_OUT`).
 */
const NOT_READ = new RegExp(
  `^(?:--.*|font-family|cursor|background(?:-.*)?|${LAID_OUT.join('|')})$`,
);
/** The values that leave a property as it is by default. */
const UNSET = new Set([
  '',
  'none',
  'normal',
  'auto',
  'initial',
  'unset',
  'inherit',
  'revert',
  'horizontal-tb',
]);

/** A value only a page could work out, which could be anything. */
const WORKED_OUT_LATER =
  /\b(?:var|env|attr|calc|min|max|clamp|round|mod|rem|abs|sign|color-mix|light-dark)\(/;

/**
 * Whether some declarations have a value only a page could work out on a property read below.
 * They're read as written: a shorthand's value worked out later leaves the parts it sets empty.
 * A declaration whose name can't be told is read as one that's read.
 */
const workedOutLater = (style: CSSStyleDeclaration): boolean =>
  style.cssText.split(/;(?![^(]*\))/).some((declaration) => {
    const colon = declaration.indexOf(':');
    const name = colon > 0 ? declaration.slice(0, colon).trim() : '';
    return WORKED_OUT_LATER.test(declaration) && !NOT_READ.test(name);
  });

/** The page lengths are read on: a 1280 by 800 screen, 16-pixel text, a 720-pixel column. */
const SCREEN = { width: 1280, height: 800 };
const TEXT = 16;
/** A line's height where nothing sets it, as a share of the text's size. */
const NORMAL_LINE = 1.2;
const COLUMN = 720;
/** Pixels in each unit of length that's the same wherever it is. */
const ABSOLUTE: Readonly<Record<string, number>> = {
  px: 1,
  pt: 4 / 3,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
};
/** Each unit read against the text's size, as a share of that size. */
const RELATIVE: Readonly<Record<string, number>> = {
  em: 1,
  ex: 0.5,
  ch: 0.5,
  cap: 0.7,
  ic: 1,
};
/** Text's sizes by name, as browsers give them: each starts again, whatever's around it. */
const FONT_SIZES: Readonly<Record<string, number>> = {
  'xx-small': 9,
  'x-small': 10,
  small: 13,
  medium: 16,
  large: 18,
  'x-large': 24,
  'xx-large': 32,
  'xxx-large': 48,
};
/** How much `smaller` and `larger` change text's size. */
const STEP = 1.2;

/** The smallest text a person reads: a posting's fine print is twice that. */
const FINE_PRINT = 6;
/** The faintest words a person reads, as an opacity and a colour's alpha together. */
const FAINTEST = 0.2;
/**
 * Letters this close, as a share of the text's size, overlap past reading: a posting's own
 * spacing is a fraction of that.
 */
const CRAMMED = -0.5;
/**
 * Further back than a hanging indent goes (an inch or so), and past where a posting's column
 * starts on a screen: words moved there are off the page.
 */
const OFF_PAGE = -200;
/** A screen and more away: words moved there are out of sight. */
const FAR = 2000;
/** A box this small that clips what's in it shows none of it. */
const BOX = 1;
/**
 * Overflows that keep a box's words in it both ways, as the other way then scrolls: all but
 * `visible` and `clip`.
 */
const SCROLLS = new Set(['hidden', 'auto', 'scroll', 'overlay']);

/** A screen's or a container's unit: a hundredth of its width, or of its height. */
const screenUnit = (unit: string): number | undefined => {
  if (!/^(?:[sld]?v|cq)/.test(unit)) return undefined;
  return /(?:w|i|max)$/.test(unit) ? SCREEN.width / 100 : SCREEN.height / 100;
};

/**
 * What a length is read against: the text's size (`em`), the pixels in 1%, the height of the line
 * it's on (`lh`), and the text's size and line height of the page's root element (`rem`, `rlh`).
 */
interface Basis {
  readonly em: number;
  readonly percent: number;
  readonly lh: number;
  readonly rem: number;
  readonly rlh: number;
}
/** A length in pixels on that page, read against a basis. Nothing for a keyword. */
function pixels(value: string, basis: Basis): number | undefined {
  const found = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z%]*)$/.exec(value);
  if (found === null) return undefined;
  const [, amount = '', unit = ''] = found;
  const { em, percent, lh, rem, rlh } = basis;
  const against: Readonly<Record<string, number>> = { '': 1, '%': percent, lh, rem, rlh };
  const share = RELATIVE[unit];
  const each =
    against[unit] ?? ABSOLUTE[unit] ?? (share === undefined ? screenUnit(unit) : share * em);
  return each === undefined ? undefined : Number(amount) * each;
}

/** A number or a percentage as a fraction: 0.1 for "10%". */
const fraction = (value: string): number | undefined => {
  const found = /^([+-]?(?:\d+\.?\d*|\.\d+))(%?)$/.exec(value);
  return found === null ? undefined : Number(found[1]) / (found[2] === '%' ? 100 : 1);
};

/** A colour's alpha: after its slash, or its fourth part in the older way of writing it. */
const alpha = (colour: string): number | undefined => {
  if (colour === 'transparent') return 0;
  const said =
    /\/\s*([^\s)]+)\s*\)$/.exec(colour)?.[1] ??
    /^(?:rgba?|hsla?)\((?:[^,()]+,){3}\s*([^\s,)]+)\s*\)$/.exec(colour)?.[1];
  return said === undefined ? undefined : fraction(said);
};

/** A colour as drawn: red, green and blue from 0 to 255, and its alpha from 0 to 1. */
interface Rgba {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

/** What turns any colour a page can write into numbers: a canvas's paint, as it reads it. */
let paint: OffscreenCanvasRenderingContext2D | null | undefined;

/**
 * A colour's numbers, however it's written (`#fff`, `white`, `hsl(…)`); none where it isn't a
 * colour on its own, as `currentcolor` or a value a page works out isn't.
 */
function rgbaOf(colour: string): Rgba | undefined {
  if (UNSET.has(colour) || colour === 'currentcolor' || WORKED_OUT_LATER.test(colour)) {
    return undefined;
  }
  paint ??=
    typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  if (paint === null) return undefined;
  const canvas = paint;
  // A colour it can't read leaves the paint as it was, so it's read from two paints.
  const readOver = (before: string) => {
    canvas.fillStyle = before;
    canvas.fillStyle = colour;
    return canvas.fillStyle;
  };
  const drawn = readOver('black');
  if (typeof drawn !== 'string' || drawn !== readOver('white')) return undefined;
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(drawn);
  if (hex !== null) {
    const [red = 0, green = 0, blue = 0] = hex.slice(1).map((pair) => Number.parseInt(pair, 16));
    return { red, green, blue, alpha: 1 };
  }
  // A colour kept in another space (`oklch(…)`, `color(display-p3 …)`) isn't weighed here.
  const numbers = (/^rgba?\(([^)]*)\)$/.exec(drawn)?.[1] ?? '').split(',').map(Number);
  const [red, green, blue, alpha = 1] = numbers;
  if (numbers.length > 4 || !numbers.every((number) => Number.isFinite(number))) return undefined;
  if (red === undefined || green === undefined || blue === undefined) return undefined;
  return { red, green, blue, alpha };
}

/** How light a colour looks, from 0 for black to 1 for white (WCAG's relative luminance). */
function lightness({ red, green, blue }: Rgba): number {
  const [r = 0, g = 0, b = 0] = [red, green, blue].map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether words in `ink` drawn over `paper` are under 1.1 to 1 apart, which no one reads. */
function lost(ink: Rgba, paper: Rgba): boolean {
  const mix = (of: 'red' | 'green' | 'blue') => ink[of] * ink.alpha + paper[of] * (1 - ink.alpha);
  const drawn = { red: mix('red'), green: mix('green'), blue: mix('blue'), alpha: 1 };
  const [light = 0, dark = 0] = [lightness(drawn), lightness(paper)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05) < 1.1;
}

/** A shadow's colour: its own, or the words' `color` where it's given none (`currentcolor`). */
type Shade = Rgba | 'ink';

/**
 * The colours a declared `text-shadow` draws words in: none for `none`, and not known where one
 * can't be weighed.
 */
function shadesOf(value: string): Shade[] | undefined {
  if (UNSET.has(value)) return [];
  const found: Shade[] = [];
  for (const shadow of value.split(/,(?![^(]*\))/u)) {
    const parts = (shadow.match(/[a-z-]+\([^)]*\)|[^\s()]+/gu) ?? []).filter(
      (part) => !/^[-+]?[\d.]/u.test(part),
    );
    const [part] = parts;
    if (parts.length > 1) return undefined;
    if (part === undefined || part === 'currentcolor') {
      found.push('ink');
      continue;
    }
    const colour = rgbaOf(part);
    if (colour === undefined) return undefined;
    found.push(colour);
  }
  return found;
}

/**
 * Whether words are drawn only in colours lost against a background the markup draws behind
 * them: their fill or ink, and every shadow they cast. A shadow in their ink where the markup
 * gives none is drawn in the board's own, which isn't known.
 */
function colouredAway({ fills, inks, shades, papers }: Seen): boolean {
  if (shades === undefined || (shades.includes('ink') && inks.length === 0)) return false;
  const cast = shades.flatMap((shade) => (shade === 'ink' ? inks : [shade]));
  return papers.some(
    (paper) =>
      (fills ?? inks).some((ink) => lost(ink, paper)) && cast.every((shade) => lost(shade, paper)),
  );
}

const read = (style: CSSStyleDeclaration, name: string) =>
  style.getPropertyValue(name).trim().toLowerCase();
const numbers = (found: readonly (number | undefined)[]): number[] =>
  found.filter((each) => each !== undefined);
/** Every length in a value, in pixels: one can hold several, and keywords (`-1em hanging`). */
const lengthsIn = (value: string, basis: Basis): number[] =>
  numbers(value.split(/[\s,/]+/).map((part) => pixels(part, basis)));
/**
 * The pixels in 1% of a property: a raised or lowered line's share of its line's height, spacing's
 * of the text's size, and the rest of the column's width, as margins, padding, indents and moves
 * across are. A move down is a share of a height markup doesn't give, and the column stands in.
 */
const percentOf = (name: string, size: number, line: number): number =>
  name === 'vertical-align' || name === 'baseline-shift'
    ? line / 100
    : /^(?:letter|word)-spacing$/.test(name)
      ? size / 100
      : COLUMN / 100;
const least = (values: readonly number[]) =>
  values.length === 0 ? undefined : Math.min(...values);
/** The furthest of some moves, either way. */
const furthest = (moves: readonly number[]): number | undefined =>
  moves.reduce<number | undefined>(
    (far, at) => (far === undefined || Math.abs(at) > Math.abs(far) ? at : far),
    undefined,
  );

/**
 * Whether some declarations hide what they're on by themselves, whatever is around it: not shown,
 * not visible, a property posting's words aren't known to use, or a value worked out only on a
 * page where it's read. What a length hides depends on what's around it, so it's read below.
 */
function hidesAlone(style: CSSStyleDeclaration): boolean {
  const value = (name: string) => read(style, name);
  return (
    workedOutLater(style) ||
    [...style].some((name) => !KNOWN.test(name) && !UNSET.has(value(name))) ||
    value('display') === 'none' ||
    ['hidden', 'collapse'].includes(value('visibility')) ||
    value('content-visibility') === 'hidden'
  );
}

/**
 * A line's height as it's inherited: said as a number alone (or `normal`), a share of the text's
 * size, which the text inside reads again against its own; said any other way, pixels.
 */
type Line = { readonly share: number } | { readonly pixels: number };
const heightOf = (line: Line, size: number): number =>
  'share' in line ? line.share * size : line.pixels;

/** A line height as it's inherited. */
const lineOf = (value: string, basis: Basis): Line | undefined => {
  if (value === 'normal') return { share: NORMAL_LINE };
  if (/^[\d.]+$/.test(value)) return { share: Number(value) };
  const height = pixels(value, basis);
  return height === undefined ? undefined : { pixels: height };
};

/** What an element's style makes of the text in it, carried on to the elements in it. */
interface Seen {
  /** The text's size in pixels, before zoom. */
  size: number;
  /** The line's height, inherited. */
  line: Line;
  /**
   * How far down its line sets the text: half the line's height past the text's size, and at
   * least as far as the line it's inside, as a line inside another sits on it.
   */
  leading: number;
  /**
   * Whether it's hidden with all that's in it, by a length of a screen and more on any property,
   * which could move words that far (padding, spacing, a wide box with its words to the right) and
   * which no measured posting needed, or by a box too small to show it that clips it (a screen
   * reader's "visually hidden" among them, and a line too short to show).
   */
  hidden: boolean;
  /** Zoom and opacity, each multiplied down the tree. */
  zoom: number;
  opacity: number;
  /** The alpha of the text's colour, and of its fill where one is set: both inherited. */
  colour: number;
  fill: number | undefined;
  /**
   * The colours the markup draws the text in, and its fill in where one is set, every one its
   * rules give: both inherited, and none where it sets none.
   */
  inks: readonly Rgba[];
  fills: readonly Rgba[] | undefined;
  /**
   * The colours the text's shadows draw it in, none where it casts none, and not known where one
   * can't be weighed: inherited.
   */
  shades: readonly Shade[] | undefined;
  /**
   * The solid colours the markup draws behind the text, by the nearest box of its that draws one:
   * none where none does, or where that box draws a picture, a gradient or a see-through colour,
   * as what's behind then can't be told.
   */
  papers: readonly Rgba[];
  /** Letter spacing and the first line's indent, in pixels: both inherited. */
  spacing: number;
  indent: number;
  /** How far the box has been moved, across and down, added up down the tree. */
  x: number;
  y: number;
}

const PAGE: Seen = {
  size: TEXT,
  line: { share: NORMAL_LINE },
  leading: 0,
  hidden: false,
  zoom: 1,
  opacity: 1,
  colour: 1,
  fill: undefined,
  inks: [],
  fills: undefined,
  shades: [],
  papers: [],
  spacing: 0,
  indent: 0,
  x: 0,
  y: 0,
};

/**
 * What some declarations make of the text in an element, from what its parent's made of it.
 * Where they disagree, the one that hides most is taken: the page's rules aren't weighed against
 * each other, so this errs towards leaving words out.
 */
function seenAs(styles: readonly CSSStyleDeclaration[], from: Seen, root: Seen): Seen {
  const values = (name: string) =>
    styles.map((style) => read(style, name)).filter((value) => value !== '');
  const rooted = { rem: root.size, rlh: heightOf(root.line, root.size) };
  // A text size is read against the text around it, and its `lh` against the line around it.
  const around: Basis = {
    em: from.size,
    percent: from.size / 100,
    lh: heightOf(from.line, from.size),
    ...rooted,
  };
  const sizes = values('font-size').map((value) =>
    value === 'smaller'
      ? from.size / STEP
      : value === 'larger'
        ? from.size * STEP
        : (FONT_SIZES[value] ?? pixels(value, around)),
  );
  const size = least(numbers(sizes)) ?? from.size;
  // A line height is read against the text's size here, and its `lh` against the line around it.
  const lineBasis: Basis = { ...around, em: size, percent: size / 100 };
  const lines = values('line-height')
    .map((value) => lineOf(value, lineBasis))
    .filter((each) => each !== undefined);
  // The tallest, which sets its words furthest down; or the line around it, inherited.
  const line = lines.reduce<Line>(
    (tallest, each) => (heightOf(each, size) > heightOf(tallest, size) ? each : tallest),
    lines[0] ?? from.line,
  );
  const height = heightOf(line, size);
  const basisOf = (name: string): Basis =>
    name === 'font-size'
      ? around
      : name === 'line-height'
        ? lineBasis
        : { em: size, percent: percentOf(name, size, height), lh: height, ...rooted };
  // A property by its physical and logical names alike: postings run left to right, top down.
  const lengths = (...names: string[]) =>
    names.flatMap((name) => values(name).flatMap((value) => lengthsIn(value, basisOf(name))));
  const far = styles.some((style) =>
    [...style].some((name) =>
      lengthsIn(read(style, name), basisOf(name)).some((length) => Math.abs(length) >= FAR),
    ),
  );
  const downward = ['overflow-y', 'overflow-block'].flatMap(values);
  const sideways = ['overflow-x', 'overflow-inline'].flatMap(values);
  // Any overflow but `visible` keeps a box's words in it, and any but `clip` keeps them in the
  // other way too, as that way then scrolls.
  const keeps = (way: readonly string[], other: readonly string[]) =>
    way.some((overflow) => overflow === 'clip' || SCROLLS.has(overflow)) ||
    other.some((overflow) => SCROLLS.has(overflow));
  const tiny = (...names: string[]) => lengths(...names).some((length) => length <= BOX);
  const boxed =
    (keeps(downward, sideways) &&
      (height <= BOX || tiny('height', 'max-height', 'block-size', 'max-block-size'))) ||
    (keeps(sideways, downward) && tiny('width', 'max-width', 'inline-size', 'max-inline-size'));
  const placed = values('position').some((position) => position !== 'static');
  const across =
    furthest(lengths('left', 'inset-inline-start')) ??
    -(furthest(lengths('right', 'inset-inline-end')) ?? 0);
  const down =
    furthest(lengths('top', 'inset-block-start')) ??
    -(furthest(lengths('bottom', 'inset-block-end')) ?? 0);
  // What pushes the words in a box along, before and above them, as a margin does.
  const push = (...names: string[]) => furthest(lengths(...names)) ?? 0;
  // The colours set here: none where none is, and not known where one can't be weighed.
  const colours = (name: string) => {
    const found = values(name)
      .filter((value) => !UNSET.has(value) && value !== 'currentcolor')
      .map(rgbaOf);
    return found.every((colour) => colour !== undefined) ? found : undefined;
  };
  const known = <T>(found: readonly Rgba[] | undefined, before: T) =>
    found === undefined ? [] : found.length > 0 ? found : before;
  const inks = known(colours('color'), from.inks);
  // Filled with `currentcolor`, words are drawn in their ink.
  const fills = values('-webkit-text-fill-color').includes('currentcolor')
    ? undefined
    : known(colours('-webkit-text-fill-color'), from.fills);
  // A shadow shows words whatever their colour, unless it's lost as they are.
  const shadows = values('text-shadow')
    // `text-shadow` is inherited, so these take the shadow of the text around.
    .filter((value) => !['inherit', 'unset', 'revert'].includes(value))
    .map(shadesOf);
  const shades =
    shadows.length === 0
      ? from.shades
      : shadows.every((each) => each !== undefined)
        ? shadows.flat()
        : undefined;
  // A box's own background is what's behind its words; a clear one shows the box's behind it.
  const backgrounds = colours('background-color')?.filter((colour) => colour.alpha !== 0);
  // A background a page works out (`background: var(--navy)`) leaves each part of it unset.
  const pictured =
    values('background').some((value) => WORKED_OUT_LATER.test(value)) ||
    values('background-image').some((image) => !UNSET.has(image)) ||
    values('background-clip').some((clip) => clip.includes('text')) ||
    values('-webkit-background-clip').some((clip) => clip.includes('text'));
  const papers = pictured
    ? []
    : backgrounds?.length === 0
      ? from.papers
      : backgrounds?.every((colour) => colour.alpha > 0.95) === true
        ? backgrounds
        : [];
  return {
    size,
    line,
    leading: Math.max(from.leading, (height - size) / 2),
    hidden: from.hidden || far || boxed,
    zoom: from.zoom * (least(numbers(values('zoom').map(fraction))) ?? 1),
    opacity: from.opacity * (least(numbers(values('opacity').map(fraction))) ?? 1),
    colour: least(numbers(values('color').map(alpha))) ?? from.colour,
    fill: least(numbers(values('-webkit-text-fill-color').map(alpha))) ?? from.fill,
    inks,
    fills,
    shades,
    papers,
    spacing: least(lengths('letter-spacing')) ?? from.spacing,
    indent: furthest(lengths('text-indent')) ?? from.indent,
    x:
      from.x +
      push('margin-left', 'margin-inline-start') +
      push('padding-left', 'padding-inline-start') +
      push('border-left-width', 'border-inline-start-width') +
      (placed ? across : 0),
    y:
      from.y +
      push('margin-top', 'margin-block-start') +
      push('padding-top', 'padding-block-start') +
      push('border-top-width', 'border-block-start-width') +
      // A raised line goes up, a lowered one down. Firefox raises and lowers by `baseline-shift`,
      // which `vertical-align` sets; Chromium does only in SVG, so there it errs towards hiding.
      -push('vertical-align', 'baseline-shift') +
      (placed ? down : 0),
  };
}

/** Whether text so seen is too small, faint or crammed to read, or off the page. */
function unreadable(seen: Seen): boolean {
  const offPage = (at: number) => at <= OFF_PAGE || at >= FAR;
  return (
    seen.hidden ||
    seen.size * seen.zoom < FINE_PRINT ||
    seen.opacity * (seen.fill ?? seen.colour) < FAINTEST ||
    colouredAway(seen) ||
    seen.spacing <= CRAMMED * seen.size ||
    offPage(seen.x) ||
    offPage(seen.y + seen.leading) ||
    offPage(seen.x + seen.indent) ||
    seen.indent >= COLUMN
  );
}

/**
 * The declarations the page's own style rules give each element. The rules are read with a
 * stylesheet made here, which fetches nothing (`replaceSync` skips `@import`). Nothing is caught:
 * rules that can't be read stop the read, rather than let their words through.
 */
function rulesOf(page: Document): Map<Element, CSSStyleDeclaration[]> {
  const given = new Map<Element, CSSStyleDeclaration[]>();
  const css = [...page.querySelectorAll('style')].map(({ textContent }) => textContent);
  if (css.join('').trim() === '') return given;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css.join('\n'));
  const readAll = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        // A rule for an element's first line or letter is read as the element's own.
        const selector = rule.selectorText.replace(/::?first-(?:line|letter)\b/g, ':is(*)');
        for (const element of page.querySelectorAll(selector)) {
          given.set(element, [...(given.get(element) ?? []), rule.style]);
        }
      }
      // Rules inside `@media`, `@supports` and nesting count as well.
      if (rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule) readAll(rule.cssRules);
    }
  };
  readAll(sheet.cssRules);
  return given;
}

/** Whether a closed `<details>` keeps a node from sight: all of it but its summary. */
const folded = (node: Node): boolean => {
  const parent = node.parentElement;
  return (
    parent?.localName === 'details' &&
    !parent.hasAttribute('open') &&
    node !== parent.querySelector(':scope > summary')
  );
};

/** The elements a browser draws an old `background` picture on, and with `marquee` a `bgcolor`. */
const TABLE_PARTS = new Set(['body', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th']);

/**
 * What a table's old `bgcolor` and `background` attributes draw behind an element, as a style: a
 * page's own rules come after it. A colour CSS can't read is one a page works out by older rules,
 * and a picture is a picture whichever it is. On any other element they draw nothing.
 */
function drawnBy(element: Element): CSSStyleDeclaration[] {
  const named = element.localName;
  const attribute = (name: string) => element.getAttribute(name)?.trim() ?? '';
  const colour = TABLE_PARTS.has(named) || named === 'marquee' ? attribute('bgcolor') : '';
  const picture = TABLE_PARTS.has(named) ? attribute('background') : '';
  if (colour === '' && picture === '') return [];
  const drawn = element.ownerDocument.createElement('i').style;
  if (colour !== '') drawn.backgroundColor = colour;
  if (colour !== '' && drawn.backgroundColor === '') {
    drawn.setProperty('background-color', 'var(--bgcolor)');
  }
  if (picture !== '') drawn.backgroundImage = 'url(about:blank)';
  return [drawn];
}

/**
 * Which nodes of a parsed page a person wouldn't see. An element by what it is, its attributes,
 * and what its own style and the page's rules do to everything in it; where it's unseen, so is
 * all of it. Text by what the elements around it make of it, as one inside can start its size,
 * colour or place again.
 */
export function unseenIn(page: Document): (node: Node) => boolean {
  const ruled = rulesOf(page);
  const known = new WeakMap<Element, Seen>();
  const stylesOf = (element: Element) => [
    ...drawnBy(element),
    ...(ruled.get(element) ?? []),
    ...(element instanceof HTMLElement ? [element.style] : []),
  ];
  const seenOf = (element: Element | null): Seen => {
    if (element === null) return PAGE;
    const already = known.get(element);
    if (already !== undefined) return already;
    // `rem` and `rlh` are read against the root element, except on it.
    const root = element === page.documentElement ? PAGE : seenOf(page.documentElement);
    const seen = seenAs(stylesOf(element), seenOf(element.parentElement), root);
    known.set(element, seen);
    return seen;
  };
  return (node) => {
    if (folded(node)) return true;
    if (node instanceof Text) return unreadable(seenOf(node.parentElement));
    if (!(node instanceof Element)) return false;
    return (
      UNSHOWN.has(node.localName) ||
      node.hasAttribute('hidden') ||
      node.getAttribute('aria-hidden') === 'true' ||
      (node.localName === 'dialog' && !node.hasAttribute('open')) ||
      stylesOf(node).some(hidesAlone)
    );
  };
}
