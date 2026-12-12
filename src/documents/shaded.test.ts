import { describe, expect, it } from 'vitest';
import type { Block, PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import type { Profile } from '../profiles/profile';
import { partsOf, plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { SHADED, shaded } from './shaded';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const GREY = '#ebebeb';

const HEADINGS = [
  'Summary',
  'Experience',
  'Education',
  'Skills',
  'Projects',
  'Certificates',
  'Languages',
];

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

describe('a resume set in Shaded', () => {
  it('heads each section in bold at 11 points, on a grey band across the column', () => {
    const pages = pagesIn(shaded);
    const headings = textsIn(pages).filter(({ text }) => HEADINGS.includes(text));
    expect(headings.map(({ text }) => text)).toEqual(HEADINGS);
    expect(headings.every(({ run }) => run.size === 11 && run.face === INTER_FOR_TESTS.bold)).toBe(
      true,
    );
    // The bands are the only rules: no hairline under a heading. Each is the column's width, from
    // 3 points above the heading's 16-point line to 3 below it.
    const bands = rulesIn(pages);
    expect(bands.map(({ x, width, thickness, colour }) => [x, width, thickness, colour])).toEqual(
      HEADINGS.map(() => [54, A4.width - 2 * 54, 3 + 16 + 3, GREY]),
    );
    headings.forEach(({ x, baseline }, at) => {
      const band = bands[at];
      expect(x).toBe(60);
      expect(baseline).toBeGreaterThan((band?.y ?? 0) + 3);
      expect(baseline).toBeLessThan((band?.y ?? 0) + 3 + 16);
    });
  });

  it('leaves 16 points above each band and 8 between it and its section', () => {
    const { body } = partsOf(LINNEA, INTER_FOR_TESTS, SHADED);
    const headings = body.flatMap((block, at) =>
      block.kind === 'paragraph' && HEADINGS.includes(block.runs[0]?.text ?? '')
        ? [[body[at - 1], block.shade, body[at + 1]]]
        : [],
    );
    const space = (height: number): Block => ({ kind: 'space', height });
    expect(headings).toEqual(HEADINGS.map(() => [space(16), { colour: GREY, pad: 3 }, space(8)]));
  });

  it('sets Plain’s words, and all but the headings at Plain’s size and place across', () => {
    const across = (pages: readonly Page[]) =>
      textsIn(pages).map(({ text, x, run }) =>
        HEADINGS.includes(text) ? [text] : [text, x, run.size],
      );
    expect(across(pagesIn(shaded))).toEqual(across(pagesIn(plain)));
  });
});
