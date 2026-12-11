import { setAs, widthOf, type Face } from './fonts';

/*
 * A paragraph broken into lines within a width, ragged right, as documents set it: at a space,
 * after a hyphen or dash inside a word, and inside a word only when the word alone is wider than
 * the line. A line is measured as the PDF sets it: each run's stretch on it as one, kerned, and
 * the spaces it ends on left out.
 */

/** A stretch of a paragraph in one face and size, linked to `link` if it's given. */
export interface Run {
  readonly text: string;
  readonly face: Face;
  readonly size: number;
  /** An address the text opens: a web page ("https://…"), an email ("mailto:…") or a phone. */
  readonly link?: string;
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
function breakAfter(graphemes: readonly Grapheme[], at: number): 'may' | 'must' | undefined {
  const grapheme = graphemes[at]?.text;
  if (grapheme === '\n') return 'must';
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
 * Graphemes `from` to `to` as a line, each run's part placed, with the spaces and the break it ends
 * on left out.
 */
function lineOf(
  runs: readonly Run[],
  graphemes: readonly Grapheme[],
  from: number,
  to: number,
): Line {
  let end = to;
  while (end > from && /^[ \n]$/.test(graphemes[end - 1]?.text ?? '')) end -= 1;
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

/**
 * `runs` as lines no wider than `width` points, but for a single grapheme wider than that. A width
 * below 0, or not a number, is 0: a grapheme a line.
 */
export function linesOf(runs: readonly Run[], width: number): Line[] {
  const graphemes = graphemesOf(runs);
  // An empty stretch always fits, so each pass below ends with something on a line.
  const room = Number.isNaN(width) ? 0 : Math.max(0, width);
  const fits = (from: number, to: number) =>
    lineOf(runs, graphemes, from, to).width <= room + ROUNDING;
  const lines: Line[] = [];
  let start = 0;
  let end = 0;
  for (let at = 0; at < graphemes.length; at += 1) {
    const kind = breakAfter(graphemes, at);
    if (kind === undefined && at < graphemes.length - 1) continue;
    const stop = at + 1;
    if (!fits(start, stop)) {
      if (end > start) {
        lines.push(lineOf(runs, graphemes, start, end));
        start = end;
      }
      while (!fits(start, stop)) {
        let cut = start + 1;
        while (cut < stop && fits(start, cut + 1)) cut += 1;
        // The spaces and the break after the cut end its line, as at any break, not start the next.
        while (cut < stop && /^[ \n]$/.test(graphemes[cut]?.text ?? '')) cut += 1;
        lines.push(lineOf(runs, graphemes, start, cut));
        start = cut;
      }
    }
    end = stop;
    // Unless a cut's line took the break already.
    if (kind === 'must' && end > start) {
      lines.push(lineOf(runs, graphemes, start, end));
      start = end;
    }
  }
  if (end > start) lines.push(lineOf(runs, graphemes, start, end));
  return lines;
}
