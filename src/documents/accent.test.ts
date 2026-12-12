import { describe, expect, it } from 'vitest';
import { accent } from './accent';
import type { PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf, type Page } from './pages';
import type { Profile } from '../profiles/profile';
import { plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const WINE = '#7a1f2e';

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

describe('a resume set in Accent', () => {
  it('sets the name and each section’s heading in wine, and the rest in black', () => {
    const texts = textsIn(pagesIn(accent));
    expect(texts.filter(({ run }) => run.colour === WINE).map(({ text }) => text)).toEqual([
      'Linnea Haverkamp',
      'Summary',
      'Experience',
      'Education',
      'Skills',
      'Projects',
      'Certificates',
      'Languages',
    ]);
    // The headline and the contact line too are in black, as every other line.
    const black = texts.filter(({ run }) => run.colour === undefined).map(({ text }) => text);
    expect(black).toContain('Harbour pilot and deck officer');
    expect(black).toContain('linnea.haverkamp@example.com');
    expect(texts.every(({ run }) => run.colour === undefined || run.colour === WINE)).toBe(true);
  });

  it('rules each heading 1 point thick in wine', () => {
    const rules = rulesIn(pagesIn(accent));
    expect(rules).toHaveLength(7);
    expect(rules.every(({ colour, thickness }) => colour === WINE && thickness === 1)).toBe(true);
  });

  it('sets every line as Plain does, at its size and its place across the page', () => {
    // Down the page, each thicker rule puts what follows 0.4 points lower.
    const where = (pages: readonly Page[]) =>
      textsIn(pages).map(({ text, x, run }) => [text, x, run.size]);
    expect(where(pagesIn(accent))).toEqual(where(pagesIn(plain)));
  });
});
