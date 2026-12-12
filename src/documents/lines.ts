import { setAs, widthOf, type Face } from './fonts';

/*
 * A paragraph broken into lines within a width, ragged right, as documents set it: at a space,
 * after a hyphen or dash inside a word, and inside a word only when the word alone is wider than
 * the line. A run set whole, as an address, is broken like one word. A line is measured as the PDF
 * sets it: each run's stretch on it as one, kerned, and the spaces and separator it ends on left
 * out.
 */

/** A colour as six hex digits, "#1F3B57". */
export type Colour = `#${string}`;

/**
 * A stretch of a paragraph in one face and size, linked to `link` if it's given, in black unless
 * `colour` says otherwise.
 */
export interface Run {
  readonly text: string;
  readonly face: Face;
  readonly size: number;
  /** An address the text opens: a web page ("https://…"), an email ("mailto:…") or a phone. */
  readonly link?: string;
  readonly colour?: Colour;
  /**
   * Whether the run is kept on one line, as an address or a phone number is: a line breaks inside
   * it only where it's wider than the line on its own, as inside a word.
   */
  readonly whole?: boolean;
  /**
   * Whether the run only separates what's either side of it, as the " · " between contact details
   * does: a line ending after it leaves it out, as it leaves out the spaces it ends on.
   */
  readonly separator?: boolean;
}

/** A run's part of a line: its text as set, where it starts and how wide it is, in points. */
export interface Placed {
  readonly run: Run;
  readonly text: string;
  readonly x: number;
  readonly width: number;
}

export interface Line {
  readonly parts: readonly Placed[];
  /** From the line's start to the end of its last character, in points. */
  readonly width: number;
}

/** One grapheme of the paragraph, with the run it's in. */
interface Grapheme {
  readonly run: number;
  readonly text: string;
}

const SEGMENTER = new Intl.Segmenter('en', { granularity: 'grapheme' });

/**
 * A hyphen or dash a line may end after, inside a word and not before another dash: hyphen-minus,
 * hyphen, en dash and em dash.
 */
const DASH = /^[-\u2010\u2013\u2014]$/;

/** Space a line may break at, which is every white space but the no-break ones. */
const SPACE = /[^\S\n\u00A0\u2007\u202F]+/g;

/**
 * The paragraph's graphemes, each run's text as `setAs` gives it, with its white space as one space
 * between words, none at the paragraph's start or a line's, and a new line kept as a break.
 */
function graphemesOf(runs: readonly Run[]): Grapheme[] {
  const graphemes: Grapheme[] = [];
  runs.forEach((run, index) => {
    const text = setAs(run.text)
      .replace(/\r\n?|[\u2028\u2029]/g, '\n')
      .replace(SPACE, ' ');
    for (const { segment } of SEGMENTER.segment(text)) {
      const last = graphemes.at(-1);
      const leading = last === undefined || last.text === ' ' || last.text === '\n';
      if (segment === ' ' && leading) continue;
      if (segment === '\n' && last?.text === ' ') graphemes.pop();
      graphemes.push({ run: index, text: segment });
    }
  });
  return graphemes;
}

/** Whether a line may end after grapheme `at`, and whether it must. */
function breakAfter(
  runs: readonly Run[],
  graphemes: readonly Grapheme[],
  at: number,
): 'may' | 'must' | undefined {
  const grapheme = graphemes[at]?.text;
  if (grapheme === '\n') return 'must';
  // Inside a run set whole, only a new line breaks it.
  const run = graphemes[at]?.run;
  if (run !== undefined && runs[run]?.whole === true && graphemes[at + 1]?.run === run) {
    return undefined;
  }
  if (grapheme === ' ') return 'may';
  const before = graphemes[at - 1]?.text;
  const after = graphemes[at + 1]?.text;
  const inWord = (text: string | undefined) => text !== undefined && /\S/u.test(text);
  if (grapheme !== undefined && DASH.test(grapheme) && inWord(before) && inWord(after)) {
    return after !== undefined && DASH.test(after) ? undefined : 'may';
  }
  return undefined;
}

/**
 * Graphemes `from` to `to` as a line, each run's part placed, with the spaces, separator and break
 * it ends on left out.
 */
function lineOf(
  runs: readonly Run[],
  graphemes: readonly Grapheme[],
  from: number,
  to: number,
): Line {
  let end = to;
  const trailing = (grapheme: Grapheme | undefined) =>
    grapheme !== undefined &&
    (/^[ \n]$/.test(grapheme.text) || runs[grapheme.run]?.separator === true);
  while (end > from && trailing(graphemes[end - 1])) end -= 1;
  const parts: Placed[] = [];
  let x = 0;
  let at = from;
  while (at < end) {
    const index = graphemes[at]?.run ?? 0;
    let text = '';
    while (at < end && graphemes[at]?.run === index) text += graphemes[at++]?.text ?? '';
    const run = runs[index];
    if (run === undefined) continue;
    const width = widthOf(run.face, text, run.size);
    parts.push({ run, text, x, width });
    x += width;
  }
  return { parts, width: x };
}

/** A point's billionth, for widths that sum to the line's width exactly but for rounding. */
const ROUNDING = 1e-9;

/** A place a line may end, before grapheme `at`, and whether it must. */
interface Stop {
  readonly at: number;
  readonly must: boolean;
}

/** A stretch of graphemes set on its own: as wide as it ends a line, and as wide with its space. */
interface Span {
  readonly bare: number;
  readonly spaced: number;
}

/**
 * `runs` as lines no wider than `width` points, but for a single grapheme wider than that. A width
 * below 0, or not a number, is 0: a grapheme a line.
 *
 * A line takes every word that fits. Measuring it in full from its start at each word would shape
 * its text again and again, so each stretch between two places a line may end is measured once, on
 * its own. A line is about as wide as its stretches together, which says where it likely ends, and
 * only there is it measured in full: where it ends and one stretch further.
 */
export function linesOf(runs: readonly Run[], width: number): Line[] {
  const graphemes = graphemesOf(runs);
  // An empty stretch always fits, so each pass below ends with something on a line.
  const room = Number.isNaN(width) ? 0 : Math.max(0, width);
  const lineTo = (from: number, to: number) => lineOf(runs, graphemes, from, to);
  const fits = (line: Line) => line.width <= room + ROUNDING;

  const stops: Stop[] = [];
  graphemes.forEach((_, at) => {
    const kind = breakAfter(runs, graphemes, at);
    if (kind !== undefined || at === graphemes.length - 1) {
      stops.push({ at: at + 1, must: kind === 'must' });
    }
  });
  const stopAt = (index: number) => stops[index]?.at ?? graphemes.length;
  /** Where the stretch up to stop `index` starts. */
  const startOf = (index: number) => (index === 0 ? 0 : stopAt(index - 1));

  const spaces = new Map<number, number>();
  const spanOf = (from: number, to: number): Span => {
    const bare = lineTo(from, to).width;
    const last = graphemes[to - 1];
    const run = last?.text === ' ' ? runs[last.run] : undefined;
    if (last === undefined || run === undefined) return { bare, spaced: bare };
    const space = spaces.get(last.run) ?? widthOf(run.face, ' ', run.size);
    spaces.set(last.run, space);
    return { bare, spaced: bare + space };
  };
  const spans = stops.map(({ at }, index) => spanOf(startOf(index), at));

  const lines: Line[] = [];
  let start = 0;
  let next = 0;
  // A line's first stretch, from where the line starts: the rest of a word cut on the line before.
  const spanAt = (index: number): Span =>
    index === next && start !== startOf(index)
      ? spanOf(start, stopAt(index))
      : (spans[index] ?? spanOf(startOf(index), stopAt(index)));
  while (next < stops.length) {
    // The line may end at any stop up to the first it must end at.
    let last = next;
    while (last < stops.length - 1 && stops[last]?.must !== true) last += 1;
    // Where its stretches together say it ends.
    let at = next;
    let sum = 0;
    for (let stop = next; stop <= last; stop += 1) {
      const { bare, spaced } = spanAt(stop);
      if (sum + bare > room + ROUNDING) break;
      at = stop;
      sum += spaced;
    }
    // In full: on while one stretch further fits too, or back until it fits.
    let line: Line | undefined = lineTo(start, stopAt(at));
    if (fits(line)) {
      for (let further = at + 1; further <= last; further += 1) {
        const longer = lineTo(start, stopAt(further));
        if (!fits(longer)) break;
        at = further;
        line = longer;
      }
    } else {
      line = undefined;
      while (line === undefined && at > next) {
        at -= 1;
        const shorter = lineTo(start, stopAt(at));
        if (fits(shorter)) line = shorter;
      }
    }
    if (line !== undefined) {
      lines.push(line);
      start = stopAt(at);
      next = at + 1;
      continue;
    }
    // Not even the first stretch fits: a word wider than the line, cut as late as it fits.
    const stop = stopAt(next);
    while (!fits(lineTo(start, stop))) {
      let cut = start + 1;
      while (cut < stop && fits(lineTo(start, cut + 1))) cut += 1;
      // The spaces and the break after the cut end its line, as at any break, not start the next.
      while (cut < stop && /^[ \n]$/.test(graphemes[cut]?.text ?? '')) cut += 1;
      lines.push(lineTo(start, cut));
      start = cut;
    }
    // Unless a cut's line took the break already, what's left of the word starts the next line.
    if (start === stop) next += 1;
  }
  return lines;
}
