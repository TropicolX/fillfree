import { describe, expect, it } from 'vitest';
import { editorial } from './editorial';
import type { PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf, type Page } from './pages';
import { plain, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import type { FacesByTypeface } from './templates';

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

const HEADINGS = [
  'Summary',
  'Experience',
  'Education',
  'Skills',
  'Projects',
  'Certificates',
  'Languages',
];

const pagesOfSet = ({ layout, flows }: SetResume): readonly Page[] => {
  const { pages, overflow } = pagesOf(layout, flows);
  expect(overflow).toEqual([]);
  return pages;
};

const textsIn = (pages: readonly Page[]): PlacedText[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'text' ? [item] : [])));

const rulesIn = (pages: readonly Page[]): PlacedRule[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'rule' ? [item] : [])));

describe('a resume set in Editorial', () => {
  it('sets the name and each section’s heading in Source Serif 4 bold, and the rest in Inter', () => {
    const texts = textsIn(pagesOfSet(editorial(LINNEA, FACES)));
    const serif = texts.filter(({ run }) => run.face === SOURCE_SERIF_FOR_TESTS.bold);
    expect(serif.map(({ text }) => text)).toEqual(['Linnea Haverkamp', ...HEADINGS]);
    const rest = texts.filter(({ run }) => run.face !== SOURCE_SERIF_FOR_TESTS.bold);
    const { regular, bold } = INTER_FOR_TESTS;
    expect(rest.every(({ run }) => run.face === regular || run.face === bold)).toBe(true);
    // A role's title and a skill's category stay in Inter's bold.
    const inBold = rest.filter(({ run }) => run.face === bold).map(({ text }) => text);
    expect(inBold).toContain('Harbour pilot (trainee)');
    expect(inBold).toContain('Navigation: ');
  });

  it('sets each heading at 12.5 points, with Plain’s hairline under it', () => {
    const pages = pagesOfSet(editorial(LINNEA, FACES));
    const headings = textsIn(pages).filter(({ text }) => HEADINGS.includes(text));
    expect(headings.map(({ run }) => run.size)).toEqual(HEADINGS.map(() => 12.5));
    const rules = rulesIn(pages);
    expect(rules).toHaveLength(7);
    expect(rules.every(({ thickness }) => thickness === 0.6)).toBe(true);
  });

  it('sets every line where Plain does, and all but the headings at its size', () => {
    // The name and each heading sit on their own face's baseline in a line as tall as Plain's, so
    // nothing after them moves.
    const set = ['Linnea Haverkamp', ...HEADINGS];
    const where = (pages: readonly Page[]) =>
      textsIn(pages).map(({ text, x, baseline, run }) => [
        text,
        x,
        set.includes(text) ? 'its own' : baseline,
        HEADINGS.includes(text) ? 'heading' : run.size,
      ]);
    expect(where(pagesOfSet(editorial(LINNEA, FACES)))).toEqual(
      where(pagesOfSet(plain(LINNEA, INTER_FOR_TESTS))),
    );
  });
});
