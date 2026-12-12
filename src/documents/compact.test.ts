import { describe, expect, it } from 'vitest';
import { COMPACT, compact } from './compact';
import type { Block, PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import type { Profile } from '../profiles/profile';
import { partsOf, plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const pagesIn = (template: Sets): readonly Page[] => {
  const { layout, flows } = template(LINNEA, INTER_FOR_TESTS);
  const { pages, overflow } = pagesOf(layout, flows);
  expect(overflow).toEqual([]);
  return pages;
};

const textsIn = (pages: readonly Page[]): PlacedText[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'text' ? [item] : [])));

const rulesIn = (pages: readonly Page[]): PlacedRule[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'rule' ? [item] : [])));

/** The text placed with `text`'s first part. */
const find = (pages: readonly Page[], text: string): PlacedText => {
  const found = textsIn(pages).find((placed) => placed.text.startsWith(text));
  if (found === undefined) throw new Error(`${text} isn't set`);
  return found;
};

describe('a resume set in Compact', () => {
  it('sets everything inside 44 points at the sides and 40 at the top and foot', () => {
    const pages = pagesIn(compact);
    const texts = textsIn(pages);
    expect(Math.min(...texts.map(({ x }) => x))).toBe(44);
    expect(Math.max(...texts.map(({ x, width }) => x + width))).toBeCloseTo(A4.width - 44, 6);
    expect(rulesIn(pages)).toHaveLength(7);
    for (const { x, width } of rulesIn(pages)) {
      expect([x, width]).toEqual([44, A4.width - 88]);
    }
    const name = find(pages, 'Linnea Haverkamp');
    expect(name.baseline).toBeGreaterThan(40);
    expect(name.baseline).toBeLessThan(40 + 25);
    expect(Math.max(...texts.map(({ baseline }) => baseline))).toBeLessThan(A4.height - 40);
  });

  it('sets its text at Compact’s sizes, nothing smaller than 9 points', () => {
    const pages = pagesIn(compact);
    const sizeOf = (text: string) => find(pages, text).run.size;
    expect(sizeOf('Linnea Haverkamp')).toBe(20);
    expect(sizeOf('Harbour pilot and deck officer')).toBe(10);
    expect(sizeOf('linnea.haverkamp@example.com')).toBe(9);
    expect(sizeOf('Experience')).toBe(10.5);
    expect(sizeOf(LINNEA.experience[0]?.title ?? '')).toBe(9.5);
    expect(sizeOf(LINNEA.experience[0]?.location ?? '')).toBe(9);
    expect(sizeOf(LINNEA.summary.slice(0, 20))).toBe(9);
    expect(Math.min(...textsIn(pages).map(({ run }) => run.size))).toBe(9);
  });

  it('leaves 12 points above each section’s heading and 6 between entries', () => {
    const { body } = partsOf(LINNEA, INTER_FOR_TESTS, COMPACT);
    /** What comes before each block `which` picks: a space's height, or another block's kind. */
    const before = (which: (block: Block) => boolean) =>
      body.flatMap((block, at) => {
        if (!which(block)) return [];
        const previous = body[at - 1];
        return [previous?.kind === 'space' ? previous.height : previous?.kind];
      });
    const headings = before(
      (block) => block.kind === 'paragraph' && block.runs[0]?.size === COMPACT.type.heading.size,
    );
    expect(headings).toEqual([12, 12, 12, 12, 12, 12, 12]);
    // Each section's first entry under its rule; the next roles 6 below the one before.
    expect(before((block) => block.kind === 'ends')).toEqual([7, 6, 6, 7, 7, 7, 'ends']);
  });

  it('fits on one page what Plain sets on two', () => {
    expect(pagesIn(plain)).toHaveLength(2);
    expect(pagesIn(compact)).toHaveLength(1);
  });

  it('sets the same words as Plain, in the same order', () => {
    const words = (pages: readonly Page[]) =>
      textsIn(pages)
        .flatMap(({ text }) => text.split(/\s+/u))
        .filter((word) => word !== '');
    expect(words(pagesIn(compact))).toEqual(words(pagesIn(plain)));
  });
});
