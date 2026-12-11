import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import type { Block, Frame, Placed } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import type { Run } from './lines';
import { A4, LETTER, pagesOf, paperFor, paperForCountry, type Layout } from './pages';

const { regular } = INTER_FOR_TESTS;
const LEADING = 15;
const run = (text: string): Run => ({ text, face: regular, size: 11 });

/** A paragraph of `count` lines, each named for its flow and place, as "main 3". */
const lines = (name: string, count: number): Block => ({
  kind: 'paragraph',
  runs: [run(Array.from({ length: count }, (_, at) => `${name} ${String(at + 1)}`).join('\n'))],
  leading: LEADING,
});

/** A frame `rows` lines of the leading high. */
const frame = (x: number, y: number, rows: number): Frame => ({
  x,
  y,
  width: 200,
  height: rows * LEADING,
});

const textsIn = (placed: readonly Placed[]) =>
  placed.flatMap((item) => (item.kind === 'text' ? [item.text] : []));

const topOf = (placed: readonly Placed[]) =>
  Math.min(...placed.flatMap((item) => (item.kind === 'text' ? [item.baseline] : [])));

describe('a document’s pages', () => {
  it('goes on A4, or on Letter where the profile is in the US or Canada', () => {
    expect(A4.width).toBeCloseTo(595.276, 3);
    expect(A4.height).toBeCloseTo(841.89, 2);
    expect(LETTER).toEqual({ width: 612, height: 792 });
    expect(paperForCountry('US')).toBe(LETTER);
    expect(paperForCountry('ca')).toBe(LETTER);
    expect(paperForCountry('SE')).toBe(A4);
    expect(paperForCountry(undefined)).toBe(A4);
    // A profile's country as people write it, or its region where it gives none.
    const living = (location: Partial<Profile['contact']['location']>) =>
      Profile.parse({
        id: 'p',
        createdAt: 0,
        updatedAt: 0,
        name: 'Pilotage roles',
        contact: { location },
      });
    expect(paperFor(living({ country: 'United States' }))).toBe(LETTER);
    expect(paperFor(living({ country: 'canada' }))).toBe(LETTER);
    expect(paperFor(living({ region: 'Oregon' }))).toBe(LETTER);
    expect(paperFor(living({ country: 'United Kingdom' }))).toBe(A4);
    expect(paperFor(living({ country: 'Sweden' }))).toBe(A4);
    expect(paperFor(living({}))).toBe(A4);
  });

  it('lays each flow down its own frame on every page, as many pages as the longest takes', () => {
    const layout: Layout = {
      paper: A4,
      first: { main: frame(56, 200, 3), side: frame(300, 200, 3) },
      rest: { main: frame(56, 56, 4), side: frame(300, 56, 4) },
    };
    const { pages, overflow } = pagesOf(layout, {
      main: [lines('main', 9)],
      side: [lines('side', 2)],
    });
    expect(overflow).toEqual([]);
    expect(pages.map(({ placed }) => textsIn(placed))).toEqual([
      ['main 1', 'main 2', 'main 3', 'side 1', 'side 2'],
      ['main 4', 'main 5', 'main 6', 'main 7'],
      ['main 8', 'main 9'],
    ]);
    expect(pages.every(({ paper }) => paper === A4)).toBe(true);
    // The first page's frames start lower, under what only that page has.
    expect(topOf(pages[0]?.placed ?? [])).toBeCloseTo(topOf(pages[1]?.placed ?? []) + 144, 9);
  });

  it('draws what’s behind the first page first, under its text, and on no other page', () => {
    const layout: Layout = {
      paper: A4,
      first: { main: frame(56, 56, 2) },
      rest: { main: frame(56, 56, 2) },
      behind: [{ x: 0, y: 0, width: A4.width, height: 120, colour: '#1f3b57' }],
    };
    const { pages } = pagesOf(layout, { main: [lines('main', 3)] });
    expect(pages.map(({ placed }) => placed.map((item) => item.kind))).toEqual([
      ['rule', 'text', 'text'],
      ['text'],
    ]);
    expect(pages[0]?.placed[0]).toEqual({
      kind: 'rule',
      x: 0,
      y: 0,
      width: A4.width,
      thickness: 120,
      colour: '#1f3b57',
    });
  });

  it('keeps a flow with no frame after the first page to it, and names it if it runs over', () => {
    const layout: Layout = {
      paper: LETTER,
      first: { header: frame(56, 40, 2), main: frame(56, 100, 2) },
      rest: { main: frame(56, 40, 2) },
    };
    const fits = pagesOf(layout, { header: [lines('header', 2)], main: [lines('main', 4)] });
    expect(fits.overflow).toEqual([]);
    expect(fits.pages.map(({ placed }) => textsIn(placed))).toEqual([
      ['header 1', 'header 2', 'main 1', 'main 2'],
      ['main 3', 'main 4'],
    ]);
    const over = pagesOf(layout, { header: [lines('header', 5)], main: [lines('main', 1)] });
    expect(over.overflow).toEqual(['header']);
    expect(over.pages.map(({ placed }) => textsIn(placed))).toEqual([
      ['header 1', 'header 2', 'main 1'],
    ]);
  });

  it('names a flow with no frame on the first page, and gives an empty document a page', () => {
    const layout: Layout = { paper: A4, first: { main: frame(56, 56, 4) }, rest: {} };
    const { pages, overflow } = pagesOf(layout, { main: [], side: [lines('side', 1)] });
    expect(overflow).toEqual(['side']);
    expect(pages).toEqual([{ paper: A4, placed: [] }]);
  });
});
