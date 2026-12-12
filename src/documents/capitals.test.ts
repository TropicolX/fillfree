import { describe, expect, it } from 'vitest';
import { CAPITALS, capitals } from './capitals';
import type { Block, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf, type Page } from './pages';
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

const HEADINGS = [
  'SUMMARY',
  'EXPERIENCE',
  'EDUCATION',
  'SKILLS',
  'PROJECTS',
  'CERTIFICATES',
  'LANGUAGES',
];

const textsIn = (pages: readonly Page[]): PlacedText[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'text' ? [item] : [])));

describe('a resume set in Capitals', () => {
  it('heads each section in bold capitals at 10 points, with no rule under it', () => {
    const pages = pagesIn(capitals);
    const headings = textsIn(pages).filter(({ text }) => HEADINGS.includes(text));
    expect(headings.map(({ text }) => text)).toEqual(HEADINGS);
    expect(headings.every(({ run }) => run.size === 10 && run.face === INTER_FOR_TESTS.bold)).toBe(
      true,
    );
    expect(pages.flatMap(({ placed }) => placed.filter(({ kind }) => kind === 'rule'))).toEqual([]);
  });

  it('leaves 20 points above each heading and 8 between it and its section', () => {
    const { body } = partsOf(LINNEA, INTER_FOR_TESTS, CAPITALS);
    const headings = body.flatMap((block, at) =>
      block.kind === 'paragraph' && HEADINGS.includes(block.runs[0]?.text ?? '')
        ? [[body[at - 1], body[at + 1]]]
        : [],
    );
    const space = (height: number): Block => ({ kind: 'space', height });
    expect(headings).toEqual(Array.from({ length: 7 }, () => [space(20), space(8)]));
  });

  it('sets the same words as Plain, in the same order, its headings in capitals', () => {
    const words = (pages: readonly Page[]) =>
      textsIn(pages)
        .flatMap(({ text }) => text.split(/\s+/u))
        .filter((word) => word !== '');
    const plainWords = words(pagesIn(plain));
    expect(words(pagesIn(capitals))).toEqual(
      plainWords.map((word) => (HEADINGS.includes(word.toUpperCase()) ? word.toUpperCase() : word)),
    );
  });
});
