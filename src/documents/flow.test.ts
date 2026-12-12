import { describe, expect, it, vi } from 'vitest';
import { widthOf } from './fonts';
import { INTER_FOR_TESTS } from './inter.fixture';
import { depthOf, flow, type Block, type Frame, type Placed } from './flow';
import { linesOf, type Line, type Run } from './lines';
import type * as Lines from './lines';

/** How many times text has been broken into lines, `linesOf` passed through unchanged. */
const broken = vi.hoisted(() => ({ count: 0 }));
vi.mock('./lines', async (importOriginal) => {
  const original = await importOriginal<typeof Lines>();
  return {
    ...original,
    linesOf: (...args: Parameters<typeof original.linesOf>) => {
      if (args[0].length > 0) broken.count += 1;
      return original.linesOf(...args);
    },
  };
});

const { regular, bold } = INTER_FOR_TESTS;
const LEADING = 15;
const run = (text: string, face = regular, size = 11): Run => ({ text, face, size });

/** A paragraph of `count` lines, each named for its place, as "3 of 5". */
const lines = (count: number, extra: Partial<Block> = {}): Block =>
  ({
    kind: 'paragraph',
    runs: [
      run(
        Array.from({ length: count }, (_, at) => `${String(at + 1)} of ${String(count)}`).join(
          '\n',
        ),
      ),
    ],
    leading: LEADING,
    ...extra,
  }) as Block;

const heading = (text: string): Block => ({
  kind: 'paragraph',
  runs: [run(text, bold)],
  leading: LEADING,
  keepWithNext: true,
});

/** A frame `rows` lines of the leading high, the same on every page. */
const frames = (rows: number) => (): Frame => ({
  x: 56,
  y: 40,
  width: 300,
  height: rows * LEADING,
});

const baselinesIn = (frame: readonly Placed[] = []) =>
  frame.flatMap((item) => (item.kind === 'text' ? [item.baseline] : []));

const textsIn = (frame: readonly Placed[]) =>
  frame.flatMap((item) => (item.kind === 'text' ? [item.text] : [`rule ${String(item.width)}`]));

describe('blocks laid down a column', () => {
  it('sets each line on its baseline, half the leading’s spare room above the text', () => {
    const [frame] = flow([lines(2)], frames(10));
    const font = regular.files[0]?.font;
    expect(font).toBeDefined();
    const ascent = ((font?.ascent ?? 0) * 11) / (font?.unitsPerEm ?? 1);
    const descent = (-(font?.descent ?? 0) * 11) / (font?.unitsPerEm ?? 1);
    const first = 40 + (LEADING - ascent - descent) / 2 + ascent;
    expect(frame?.map((item) => (item.kind === 'text' ? [item.x, item.baseline] : []))).toEqual([
      [56, first],
      [56, first + LEADING],
    ]);
    // Inter as Fontsource 5.3.0 ships it, every file 1984 up and 494 down in 2048: at 11 points
    // on 15, (15 - 13.3096) / 2 + 10.6563.
    expect(first - 40).toBeCloseTo(11.5015, 4);
  });

  it('takes the next frame for a block that doesn’t fit, and drops space at a frame’s top', () => {
    const space: Block = { kind: 'space', height: 6 };
    const top = baselinesIn(flow([lines(1)], frames(5))[0])[0];
    // Two lines don't fit after four, so they start the next frame.
    expect(flow([lines(4), lines(2)], frames(5)).map(textsIn)).toEqual([
      ['1 of 4', '2 of 4', '3 of 4', '4 of 4'],
      ['1 of 2', '2 of 2'],
    ]);
    // Space where a frame ends, or where the flow starts, would be at a frame's top: none is kept.
    const after = flow([lines(5), space, lines(2)], frames(5));
    expect(after.map(textsIn)).toEqual([
      ['1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5'],
      ['1 of 2', '2 of 2'],
    ]);
    expect(baselinesIn(after[1])[0]).toBe(top);
    expect(baselinesIn(flow([space, lines(1)], frames(5))[0])[0]).toBe(top);
  });

  it('breaks a paragraph across frames with two lines or more on each side', () => {
    // Room for three: two stay, two go, so neither side has a line alone.
    expect(flow([lines(2), lines(4)], frames(5)).map(textsIn)).toEqual([
      ['1 of 2', '2 of 2', '1 of 4', '2 of 4'],
      ['3 of 4', '4 of 4'],
    ]);
    // Three lines can't break with two on each side, so they go together.
    expect(flow([lines(3), lines(3)], frames(5)).map(textsIn)).toEqual([
      ['1 of 3', '2 of 3', '3 of 3'],
      ['1 of 3', '2 of 3', '3 of 3'],
    ]);
  });

  it('carries a paragraph longer than a frame on through as many as it takes', () => {
    expect(flow([lines(9)], frames(4)).map(textsIn)).toEqual([
      ['1 of 9', '2 of 9', '3 of 9', '4 of 9'],
      ['5 of 9', '6 of 9', '7 of 9'],
      ['8 of 9', '9 of 9'],
    ]);
  });

  it('keeps a heading with the start of what follows it, space between included', () => {
    const blocks = [
      lines(3),
      heading('Experience'),
      { kind: 'space', height: 6 } as Block,
      lines(4),
    ];
    expect(flow(blocks, frames(6)).map(textsIn)).toEqual([
      ['1 of 3', '2 of 3', '3 of 3'],
      ['Experience', '1 of 4', '2 of 4', '3 of 4', '4 of 4'],
    ]);
    // With room for the heading and two lines, it stays and the paragraph breaks after two.
    expect(flow([lines(2), heading('Experience'), lines(4)], frames(5)).map(textsIn)).toEqual([
      ['1 of 2', '2 of 2', 'Experience', '1 of 4', '2 of 4'],
      ['3 of 4', '4 of 4'],
    ]);
  });

  it('keeps a rule with what follows it, as under a heading', () => {
    const rule: Block = { kind: 'rule', thickness: 1, keepWithNext: true };
    const blocks = [lines(3), heading('Experience'), rule, { kind: 'space', height: 6 } as Block];
    // The heading, its rule, the space and two lines would need 52 points, and 45 are left.
    expect(flow([...blocks, lines(4)], frames(6)).map(textsIn)).toEqual([
      ['1 of 3', '2 of 3', '3 of 3'],
      ['Experience', 'rule 300', '1 of 4', '2 of 4', '3 of 4', '4 of 4'],
    ]);
  });

  it('draws a rule across the frame, and takes the next frame for one that doesn’t fit', () => {
    const rule: Block = { kind: 'rule', thickness: 1 };
    expect(flow([lines(2), rule, lines(1)], frames(3)).map(textsIn)).toEqual([
      ['1 of 2', '2 of 2', 'rule 300'],
      ['1 of 1'],
    ]);
    expect(flow([lines(3), rule], frames(3)).map(textsIn)).toEqual([
      ['1 of 3', '2 of 3', '3 of 3'],
      ['rule 300'],
    ]);
  });

  it('draws a rule in its colour, and black where it has none', () => {
    const navy: Block = { kind: 'rule', thickness: 1, colour: '#1f3b57' };
    const [placed = []] = flow([navy, { kind: 'rule', thickness: 1 }], frames(3));
    expect(placed.map((item) => (item.kind === 'rule' ? item.colour : 'text'))).toEqual([
      '#1f3b57',
      undefined,
    ]);
  });

  it('shades a paragraph across the frame, its pad above its first line and below its last', () => {
    const shade = { colour: '#ebebeb', pad: 3 } as const;
    const [placed = []] = flow([lines(2, { shade, inset: 6 }), lines(1)], frames(10));
    const [plain = []] = flow([lines(2, { inset: 6 }), lines(1)], frames(10));
    // One band behind both lines, placed before them so their text is drawn over it.
    expect(placed[0]).toEqual({
      kind: 'rule',
      x: 56,
      y: 40,
      width: 300,
      thickness: 3 + 2 * LEADING + 3,
      colour: '#ebebeb',
    });
    // The text the pad lower, still in from the frame's left; what follows twice the pad lower.
    const [first = 0, second = 0, after = 0] = baselinesIn(plain);
    expect(
      placed.slice(1).map((item) => (item.kind === 'text' ? [item.x, item.baseline] : [])),
    ).toEqual([
      [62, first + 3],
      [62, second + 3],
      [56, after + 6],
    ]);
  });

  it('shades each part of a paragraph broken across frames behind that part', () => {
    const shade = { colour: '#ebebeb', pad: 3 } as const;
    // Room for four lines: one, then two of the four with the pad above them; then the other two
    // with the pad below them.
    const [first = [], second = []] = flow([lines(1), lines(4, { shade })], frames(4));
    const bands = (placed: readonly Placed[]) =>
      placed.flatMap((item) => (item.kind === 'rule' ? [[item.y, item.thickness]] : []));
    expect(bands(first)).toEqual([[40 + LEADING, 3 + 2 * LEADING]]);
    expect(bands(second)).toEqual([[40, 2 * LEADING + 3]]);
    expect([first, second].map(textsIn)).toEqual([
      ['1 of 1', 'rule 300', '1 of 4', '2 of 4'],
      ['rule 300', '3 of 4', '4 of 4'],
    ]);
  });

  it('measures how far blocks reach laid whole, as a frame that just holds them', () => {
    const blocks: Block[] = [
      { kind: 'space', height: 30 },
      heading('A heading'),
      { kind: 'space', height: 4 },
      { kind: 'rule', thickness: 0.6 },
      lines(3),
    ];
    const depth = depthOf(blocks, 300);
    // Space at the top dropped, as a frame drops it: a heading's line, 4, the rule and three lines.
    expect(depth).toBeCloseTo(LEADING + 4 + 0.6 + 3 * LEADING, 9);
    const frameOf = (height: number) => (): Frame => ({ x: 56, y: 40, width: 300, height });
    expect(flow(blocks, frameOf(depth))).toHaveLength(1);
    expect(flow(blocks, frameOf(depth - 0.5))).toHaveLength(2);
    expect(depthOf([], 300)).toBe(0);
    // A shade's pad counts too, above and below.
    expect(depthOf([lines(1, { shade: { colour: '#ebebeb', pad: 3 } })], 300)).toBe(LEADING + 6);
  });

  it('sets a line’s end flush right on its first line, and its start in the width left', () => {
    const dates = '2020\u20132024';
    const [frame] = flow(
      [
        {
          kind: 'ends',
          start: [run('Senior harbour pilot, Ystad pilotage and vessel traffic service', bold)],
          end: [run(dates)],
          leading: LEADING,
        },
      ],
      frames(5),
    );
    const texts = frame?.flatMap((item) => (item.kind === 'text' ? [item] : [])) ?? [];
    const end = texts.find((item) => item.text === dates);
    expect(end?.x).toBeCloseTo(56 + 300 - widthOf(regular, dates, 11), 9);
    expect(end?.baseline).toBe(texts[0]?.baseline);
    const room = 300 - widthOf(regular, dates, 11) - 11;
    const starts = texts.filter((item) => item.text !== dates);
    expect(starts.length).toBeGreaterThan(1);
    for (const start of starts) expect(start.x + start.width).toBeLessThanOrEqual(56 + room);
  });
  it('sets every line of a line’s end flush right, and under the start where it’s too wide', () => {
    const ends = (end: string): Block => ({
      kind: 'ends',
      start: [run('Harbour pilot', bold)],
      end: [run(end)],
      leading: LEADING,
    });
    const rowsIn = (frame: readonly Placed[] = []) =>
      [...new Set(baselinesIn(frame))].map((baseline) =>
        frame.flatMap((item) =>
          item.kind === 'text' && item.baseline === baseline
            ? [[item.text, Math.round((item.x - 56) * 1000) / 1000]]
            : [],
        ),
      );
    const flush = (text: string) => Math.round((300 - widthOf(regular, text, 11)) * 1000) / 1000;
    const [two] = flow([ends('Ystad\n2020\u20132024')], frames(5));
    expect(rowsIn(two)).toEqual([
      [
        ['Harbour pilot', 0],
        ['Ystad', flush('Ystad')],
      ],
      [['2020\u20132024', flush('2020\u20132024')]],
    ]);
    // Wider than half the line, so the start keeps the whole width and the end goes under it.
    const wide = 'Ystad pilotage and vessel traffic service';
    const [under] = flow([ends(wide)], frames(5));
    expect(rowsIn(under)).toEqual([[['Harbour pilot', 0]], [[wide, flush(wide)]]]);
  });

  it('sets a list item’s lines in from the left, its marker on the first line at the edge', () => {
    const text = 'Kept the bridge watch on the Ystad crossing, four sailings a day, all year';
    const item: Block = {
      kind: 'paragraph',
      runs: [run(text)],
      leading: LEADING,
      inset: 12,
      marker: [run('\u2022')],
    };
    const textOf = (line: Line) => line.parts.map((part) => part.text).join('');
    const within = linesOf([run(text)], 288).map(textOf);
    // The inset narrows the lines: across the whole width they'd break elsewhere.
    expect(linesOf([run(text)], 300).map(textOf)).not.toEqual(within);
    const [frame = []] = flow([item], frames(5));
    const rows = [...new Set(baselinesIn(frame))].map((baseline) =>
      frame.flatMap((placed) =>
        placed.kind === 'text' && placed.baseline === baseline ? [[placed.text, placed.x]] : [],
      ),
    );
    expect(rows).toEqual([
      [
        ['\u2022', 56],
        [within[0], 68],
      ],
      ...within.slice(1).map((line) => [[line, 68]]),
    ]);
    // No marker, or an inset that isn't a width, and the lines take the whole frame.
    for (const inset of [undefined, -5, Number.NaN]) {
      const [plain = []] = flow([{ ...item, inset, marker: undefined }], frames(5));
      expect(plain.map((placed) => (placed.kind === 'text' ? placed.x : 0))).toEqual(
        linesOf([run(text)], 300).map(() => 56),
      );
    }
  });

  it('sets a marker where it’s told, broken in its width level with the text, as a column', () => {
    const name = 'Navigation and seamanship';
    const textOf = (line: Line) => line.parts.map((part) => part.text).join('');
    const names = linesOf([run(name)], 90).map(textOf);
    expect(names.length).toBeGreaterThan(1);
    const item: Block = {
      kind: 'paragraph',
      runs: [run('Radar')],
      leading: LEADING,
      inset: 104,
      marker: [run(name)],
      markerAt: 8,
      markerWidth: 90,
    };
    const rowsOf = (placed: readonly Placed[]) =>
      [...new Set(baselinesIn(placed))].map((baseline) =>
        placed.flatMap((part) =>
          part.kind === 'text' && part.baseline === baseline ? [[part.text, part.x]] : [],
        ),
      );
    // The name runs on past the text: as many rows as the longer has, a leading apart.
    const [frame = []] = flow([item], frames(5));
    expect(rowsOf(frame)).toEqual([
      [
        [names[0], 64],
        ['Radar', 160],
      ],
      ...names.slice(1).map((line) => [[line, 64]]),
    ]);
    expect(new Set(baselinesIn(frame)).size).toBe(names.length);
    // With no text, no marker either.
    expect(flow([{ ...item, runs: [] }], frames(5)).flat()).toEqual([]);
    // A position or a width that isn't one, and the marker is one line at the frame's edge.
    for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const [one = []] = flow([{ ...item, markerAt: bad, markerWidth: bad }], frames(5));
      expect(rowsOf(one)).toEqual([
        [
          [name, 56],
          ['Radar', 160],
        ],
      ]);
    }
  });

  it('centres each line in the width right of its inset, a marker left where it’s set', () => {
    // Two lines, each well short of the frame, the first in two runs.
    const runs = [
      run('Harbour pilot', bold),
      run(', Ystad Pilot Station\nlinnea@example.com · +46 70 123 45 67'),
    ];
    const textsOf = (frame: readonly Placed[]) =>
      frame.flatMap((placed) => (placed.kind === 'text' ? [placed] : []));
    for (const [inset, marker] of [
      [0, undefined],
      [20, [run('\u2022')]],
    ] as const) {
      const [frame = []] = flow(
        [{ kind: 'paragraph', runs, leading: LEADING, inset, marker, align: 'centre' }],
        frames(5),
      );
      const texts = textsOf(frame).filter(({ text }) => text !== '\u2022');
      if (marker !== undefined) {
        expect(textsOf(frame)[0]).toMatchObject({ text: '\u2022', x: 56 });
      }
      const baselines = [...new Set(texts.map(({ baseline }) => baseline))];
      expect(baselines.length).toBeGreaterThan(1);
      for (const baseline of baselines) {
        const row = texts.filter((placed) => placed.baseline === baseline);
        const left = Math.min(...row.map(({ x }) => x)) - (56 + inset);
        const right = 56 + 300 - Math.max(...row.map(({ x, width }) => x + width));
        expect(left).toBeGreaterThan(20);
        expect(left).toBeCloseTo(right, 6);
      }
    }
    // A grapheme wider than the frame starts at its left edge, as a line not centred would.
    const [wide = []] = flow(
      [{ kind: 'paragraph', runs: [run('W', regular, 40)], leading: 48, align: 'centre' }],
      () => ({ x: 56, y: 40, width: 10, height: 100 }),
    );
    expect(textsOf(wide)).toMatchObject([{ text: 'W', x: 56 }]);
  });

  it('puts a row in each frame too small for any, and places nothing for no blocks', () => {
    for (const height of [0, -10, Number.NaN]) {
      const frameOf = (): Frame => ({ x: 56, y: 40, width: 300, height });
      expect(flow([lines(3), { kind: 'rule', thickness: 1 }], frameOf).map(textsIn)).toEqual([
        ['1 of 3'],
        ['2 of 3'],
        ['3 of 3'],
        ['rule 300'],
      ]);
    }
    expect(flow([], frames(5))).toEqual([]);
    expect(flow([{ kind: 'space', height: 6 }], frames(5))).toEqual([]);
  });

  it('breaks each block into lines once, however many blocks are kept with it', () => {
    const chain = Array.from({ length: 6 }, (_, at) => lines(2, { keepWithNext: at < 5 }));
    broken.count = 0;
    flow(chain, frames(40));
    expect(broken.count).toBe(6);
  });

  it('breaks a block into lines again at the width of a frame it moves on to', () => {
    // The paragraph is set in two lines in the wide frame, finds one line's room, and moves on.
    const frameAt = (index: number): Frame =>
      index === 0 ? { x: 56, y: 40, width: 300, height: 2 * LEADING } : frames(10)();
    const narrow = (index: number): Frame => ({ ...frameAt(index), width: index === 0 ? 300 : 90 });
    const words = {
      ...lines(1),
      runs: [
        run(
          'Kept the bridge watch on the crossing, four sailings a day, all year, in all weathers.',
        ),
      ],
    };
    const [first, second] = flow([lines(1), words], narrow);
    expect(textsIn(first ?? [])).toEqual(['1 of 1']);
    const widest = Math.max(
      ...(second ?? []).map((item) => (item.kind === 'text' ? item.x + item.width : 0)),
    );
    expect(widest).toBeLessThanOrEqual(56 + 90);
    expect(baselinesIn(second).length).toBeGreaterThan(2);
  });
});
