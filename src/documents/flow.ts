import { linesOf, type Colour, type Line, type Run } from './lines';

/*
 * A document's blocks laid down a column, one frame after another: each frame filled from its top,
 * and the next one taken when a block doesn't fit. A heading stays with the start of what follows
 * it, no paragraph leaves a single line alone at a frame's foot or top, and space at a frame's top
 * is dropped. Every position is in points, from the page's top left corner.
 */

/** A rectangle a column fills, top to bottom. */
export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Lines of text, `leading` points apart; with `keepWithNext`, never at a frame's foot alone. A list
 * item's lines are set `inset` points in from the frame's left, its `marker` beside them from the
 * first line, `markerAt` points in (the frame's left edge unless said): a bullet, or the dates or
 * a name in a column to the left of the text. A marker is one line however wide, or with
 * `markerWidth`, broken in that width, its lines level with the text's, the rows as many as the
 * longer has. With `align` `'centre'`, each line is centred in the width right of the inset, as a
 * header's name and contact line are; a marker stays where it's set. With a `shade`, a band of its
 * colour lies behind the paragraph across the frame. Its `role`, where it has one, says what it is
 * in the document, for a file that names it, as a Word file's Title and headings do.
 */
export interface Paragraph {
  readonly kind: 'paragraph';
  readonly runs: readonly Run[];
  readonly leading: number;
  readonly keepWithNext?: boolean;
  readonly inset?: number;
  readonly marker?: readonly Run[];
  readonly markerAt?: number;
  readonly markerWidth?: number;
  readonly align?: 'centre';
  readonly shade?: Shade;
  readonly role?: 'name' | 'heading';
}

/**
 * A band of `colour` behind a paragraph, across its frame, from `pad` points above its first line
 * to `pad` below its last, the paragraph that much taller. Broken across frames, each part has its
 * own band.
 */
export interface Shade {
  readonly colour: Colour;
  readonly pad: number;
}

/**
 * A line with words at both ends, as a role and its dates: each line of `end` flush right beside
 * the line of `start` it's level with, `start` broken in the width the widest leaves. Where that
 * would leave `start` less than half the width, `end` goes under it instead, each line flush right.
 */
export interface Ends {
  readonly kind: 'ends';
  readonly start: readonly Run[];
  readonly end: readonly Run[];
  readonly leading: number;
  readonly keepWithNext?: boolean;
}

/**
 * A line across the column, `thickness` points high, black unless `colour` says otherwise; with
 * `keepWithNext`, never at a frame's foot alone, as a rule under a heading.
 */
export interface Rule {
  readonly kind: 'rule';
  readonly thickness: number;
  readonly keepWithNext?: boolean;
  readonly colour?: Colour;
}

/** Space between blocks, dropped at a frame's top. */
export interface Space {
  readonly kind: 'space';
  readonly height: number;
}

export type Block = Paragraph | Ends | Rule | Space;

/** A run's text on a line, its baseline `baseline` points down the page. */
export interface PlacedText {
  readonly kind: 'text';
  readonly run: Run;
  readonly text: string;
  readonly x: number;
  readonly baseline: number;
  readonly width: number;
}

/** A rule, or any rectangle of colour, its top `y` points down the page. */
export interface PlacedRule {
  readonly kind: 'rule';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly thickness: number;
  readonly colour?: Colour;
}

export type Placed = PlacedText | PlacedRule;

/**
 * A block as the rows it takes in a frame: each line of text, or the rule. Parts are placed from
 * the frame's left edge.
 */
type Row =
  | {
      readonly kind: 'line';
      readonly parts: readonly Omit<PlacedText, 'baseline'>[];
      readonly height: number;
      /** Points of the height above the line and below it, as a shade's pad. */
      readonly above?: number;
      readonly below?: number;
    }
  | { readonly kind: 'rule'; readonly height: number; readonly colour?: Colour };

/** The gap between the two ends of an `Ends` line: an em of the end's size. */
const gapOf = (end: readonly Run[]) => end[0]?.size ?? 0;

const partsOf = (line: Line, from = 0): Omit<PlacedText, 'baseline'>[] =>
  line.parts.map((part) => ({
    kind: 'text',
    run: part.run,
    text: part.text,
    x: from + part.x,
    width: part.width,
  }));

/** A distance given in points, or none where it isn't one: not given, not finite, or below none. */
const pointsIn = (points: number | undefined): number =>
  points !== undefined && Number.isFinite(points) ? Math.max(0, points) : 0;

/** A block's rows in a frame `width` points wide. */
function rowsOf(block: Exclude<Block, Space>, width: number): Row[] {
  switch (block.kind) {
    case 'rule':
      return [{ kind: 'rule', height: block.thickness, colour: block.colour }];
    case 'paragraph': {
      const inset = pointsIn(block.inset);
      const markerAt = pointsIn(block.markerAt);
      // Without a width a marker is one line, however wide: wider than its room, it runs into the
      // text.
      const room = pointsIn(block.markerWidth);
      const markers = linesOf(block.marker ?? [], room > 0 ? room : Number.POSITIVE_INFINITY);
      const lines = linesOf(block.runs, width - inset);
      // A marker goes with its text: a bullet with nothing after it is no item.
      if (lines.length === 0) return [];
      // A line wider than its room, a single grapheme, starts at the inset either way.
      const startOf = (line: Line) =>
        block.align === 'centre' ? inset + Math.max(0, (width - inset - line.width) / 2) : inset;
      const count = Math.max(lines.length, markers.length);
      const pad = pointsIn(block.shade?.pad);
      return Array.from({ length: count }, (_, at): Row => {
        const marker = markers[at];
        const line = lines[at];
        const above = at === 0 ? pad : 0;
        const below = at === count - 1 ? pad : 0;
        return {
          kind: 'line',
          parts: [
            ...(marker === undefined ? [] : partsOf(marker, markerAt)),
            ...(line === undefined ? [] : partsOf(line, startOf(line))),
          ],
          height: above + block.leading + below,
          ...(pad === 0 ? {} : { above, below }),
        };
      });
    }
    case 'ends': {
      const ends = linesOf(block.end, width);
      const widest = Math.max(0, ...ends.map((line) => line.width));
      const room = ends.length === 0 ? width : width - widest - gapOf(block.end);
      const beside = room >= width / 2;
      const starts = linesOf(block.start, beside ? room : width);
      const rowOf = (start?: Line, end?: Line): Row => ({
        kind: 'line',
        parts: [
          ...(start === undefined ? [] : partsOf(start)),
          ...(end === undefined ? [] : partsOf(end, width - end.width)),
        ],
        height: block.leading,
      });
      if (!beside) {
        return [
          ...starts.map((start) => rowOf(start)),
          ...ends.map((end) => rowOf(undefined, end)),
        ];
      }
      const count = Math.max(1, starts.length, ends.length);
      return Array.from({ length: count }, (_, at) => rowOf(starts[at], ends[at]));
    }
  }
}

/** A point's billionth, for heights that sum to a frame's exactly but for rounding. */
const ROUNDING = 1e-9;

const heightOf = (rows: readonly Row[]) => rows.reduce((sum, row) => sum + row.height, 0);

/**
 * How far down a frame `width` points wide `blocks` reach, laid in it whole: a template's measure
 * of what it sets, as of a header to draw a band behind.
 */
export function depthOf(blocks: readonly Block[], width: number): number {
  let depth = 0;
  for (const block of blocks) {
    if (block.kind === 'space') {
      // As in a frame, space at its top is dropped.
      if (depth > 0) depth += block.height;
    } else {
      depth += heightOf(rowsOf(block, width));
    }
  }
  return depth;
}

/**
 * The rows of a block that must start in the same frame: all of a rule, two lines of text, or all
 * of a paragraph of three lines or fewer, which can't leave two on each side of a break.
 */
const headOf = (rows: readonly Row[]): readonly Row[] =>
  rows[0]?.kind !== 'line' || rows.length <= 3 ? rows : rows.slice(0, 2);

/** Points from a line's top to its baseline: half the leading's spare room over the tallest run. */
function baselineIn(parts: readonly Omit<PlacedText, 'baseline'>[], leading: number): number {
  let ascent = 0;
  let descent = 0;
  for (const { run } of parts) {
    const font = run.face.files[0]?.font;
    if (font === undefined) continue;
    ascent = Math.max(ascent, (font.ascent * run.size) / font.unitsPerEm);
    descent = Math.max(descent, (-font.descent * run.size) / font.unitsPerEm);
  }
  return (leading - ascent - descent) / 2 + ascent;
}

/**
 * `blocks` laid down the frames `frameAt` gives, in order: what each frame holds, one list a frame
 * used. A block's lines are broken in the width of the frame it starts in, and keep those breaks in
 * the next.
 */
export function flow(blocks: readonly Block[], frameAt: (index: number) => Frame): Placed[][] {
  const frames: Placed[][] = [];
  let frame = frameAt(0);
  let placed: Placed[] = [];
  let y = frame.y;
  const room = () => frame.y + frame.height - y;
  const empty = () => placed.length === 0 && y === frame.y;
  const nextFrame = () => {
    frames.push(placed);
    placed = [];
    frame = frameAt(frames.length);
    y = frame.y;
  };
  const place = (row: Row) => {
    if (row.kind === 'line') {
      const above = row.above ?? 0;
      const baseline = y + above + baselineIn(row.parts, row.height - above - (row.below ?? 0));
      for (const part of row.parts) placed.push({ ...part, x: frame.x + part.x, baseline });
    } else {
      const { height: thickness, colour } = row;
      const rule: PlacedRule = { kind: 'rule', x: frame.x, y, width: frame.width, thickness };
      placed.push(colour === undefined ? rule : { ...rule, colour });
    }
    y += row.height;
  };
  /** Rows of `block` placed in the frame, behind a band of its shade where it has one. */
  const placeAll = (block: Exclude<Block, Space>, rows: readonly Row[]) => {
    if (block.kind === 'paragraph' && block.shade !== undefined) {
      const thickness = heightOf(rows);
      const { colour } = block.shade;
      placed.push({ kind: 'rule', x: frame.x, y, width: frame.width, thickness, colour });
    }
    rows.forEach(place);
  };

  // Each block's rows, set once a width: where a block may start depends on every block kept with
  // it, so a chain of them would otherwise be set again for each block in it, and again to place.
  const set = new Map<Block, { readonly width: number; readonly rows: readonly Row[] }>();
  const rowsAt = (block: Exclude<Block, Space>, width: number): readonly Row[] => {
    const known = set.get(block);
    if (known?.width === width) return known.rows;
    const rows = rowsOf(block, width);
    set.set(block, { width, rows });
    return rows;
  };

  /** How much must fit in the frame for block `at` to start there. */
  const needed = (at: number): number => {
    const block = blocks[at];
    if (block === undefined) return 0;
    if (block.kind === 'space') return block.height + needed(at + 1);
    const rows = rowsAt(block, frame.width);
    const keeps = block.keepWithNext === true;
    return keeps ? heightOf(rows) + needed(at + 1) : heightOf(headOf(rows));
  };

  blocks.forEach((block, at) => {
    if (block.kind === 'space') {
      if (empty()) return;
      if (block.height > room() + ROUNDING) nextFrame();
      else y += block.height;
      return;
    }
    if (!empty() && needed(at) > room() + ROUNDING) nextFrame();
    let rows = rowsAt(block, frame.width);
    while (rows.length > 0) {
      let fit = 0;
      while (fit < rows.length && heightOf(rows.slice(0, fit + 1)) <= room() + ROUNDING) fit += 1;
      if (fit === rows.length) {
        placeAll(block, rows);
        return;
      }
      // Two lines or more on each side of a break, or the block waits for the next frame.
      let here = rows[0]?.kind === 'line' ? Math.min(fit, rows.length - 2) : fit;
      if (here < 2 && !empty()) {
        nextFrame();
        continue;
      }
      // At a frame's top, waiting gains nothing: whatever fits goes, a row at least.
      if (here < 2) here = Math.max(1, fit);
      placeAll(block, rows.slice(0, here));
      rows = rows.slice(here);
      nextFrame();
    }
  });
  if (!empty()) frames.push(placed);
  return frames;
}
