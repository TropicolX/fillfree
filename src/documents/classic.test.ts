import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { classic } from './classic';
import type { PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import { plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const pagesIn = (template: Sets, faces: Faces, profile: Profile = LINNEA): readonly Page[] => {
  const { layout, flows } = template(profile, faces);
  const { pages, overflow } = pagesOf(layout, flows);
  expect(overflow).toEqual([]);
  return pages;
};

const classicPages = (profile: Profile = LINNEA) =>
  pagesIn(classic, SOURCE_SERIF_FOR_TESTS, profile);

const textsIn = (pages: readonly Page[]): PlacedText[] =>
  pages.flatMap((page) => page.placed.flatMap((item) => (item.kind === 'text' ? [item] : [])));

/** The text placed with `text`'s first part. */
const find = (pages: readonly Page[], text: string): PlacedText => {
  const found = textsIn(pages).find((placed) => placed.text.startsWith(text));
  if (found === undefined) throw new Error(`${text} isn't set`);
  return found;
};

/** Where the line `text` is on starts and ends, from its first piece's left to its last's right. */
const extentOf = (pages: readonly Page[], text: string): [number, number] => {
  const { baseline } = find(pages, text);
  const line = textsIn(pages).filter((placed) => placed.baseline === baseline);
  return [Math.min(...line.map(({ x }) => x)), Math.max(...line.map(({ x, width }) => x + width))];
};

/** The gaps between the baselines `texts` are set on, in order. */
const gapsOf = (texts: readonly PlacedText[]): number[] => {
  const baselines = [...new Set(texts.map(({ baseline }) => baseline))];
  return baselines.slice(1).map((baseline, at) => baseline - (baselines[at] ?? 0));
};

describe('a resume set in Classic', () => {
  it('centres the name, headline and contact line across the page', () => {
    const pages = classicPages();
    for (const text of ['Linnea Haverkamp', 'Harbour pilot', 'linnea.haverkamp@example.com']) {
      const [left, right] = extentOf(pages, text);
      expect(left).toBeGreaterThan(54);
      expect((left + right) / 2).toBeCloseTo(A4.width / 2, 1);
    }
    // Plain sets the same lines from the frame's left.
    const plainPages = pagesIn(plain, INTER_FOR_TESTS);
    expect(extentOf(plainPages, 'Linnea Haverkamp')[0]).toBe(54);
    expect(extentOf(plainPages, 'linnea.haverkamp@example.com')[0]).toBe(54);
  });

  it('sets the sections from the frame’s left, as Plain does', () => {
    const pages = classicPages();
    expect(find(pages, 'Summary').x).toBe(54);
    expect(find(pages, 'Experience').x).toBe(54);
  });

  it('sets headings at 12.5 points, entry lines at 11 and the body at 10.5, all in its faces', () => {
    const pages = classicPages();
    const sizeOf = (text: string) => find(pages, text).run.size;
    expect(sizeOf('Linnea Haverkamp')).toBe(24);
    expect(sizeOf('Harbour pilot')).toBe(11.5);
    expect(sizeOf('linnea.haverkamp@example.com')).toBe(9.5);
    expect(sizeOf('Experience')).toBe(12.5);
    expect(sizeOf(LINNEA.experience[0]?.title ?? '')).toBe(11);
    expect(sizeOf(LINNEA.experience[0]?.location ?? '')).toBe(9.5);
    expect(sizeOf(LINNEA.summary.slice(0, 20))).toBe(10.5);
    const faces = new Set(textsIn(pages).map(({ run }) => run.face));
    expect(faces).toEqual(new Set([SOURCE_SERIF_FOR_TESTS.regular, SOURCE_SERIF_FOR_TESTS.bold]));
  });

  it('sets the body’s lines 15 points apart and an entry line’s 15.5', () => {
    const title = Array.from({ length: 4 }, () => 'Senior harbour pilot').join(' and ');
    const long = Profile.parse({
      ...LINNEA,
      summary: Array.from({ length: 4 }, () => LINNEA.summary).join(' '),
      experience: LINNEA.experience.map((role, at) => (at === 0 ? { ...role, title } : role)),
    });
    const texts = textsIn(classicPages(long));
    const summary = texts.filter(({ run }) => run.size === 10.5).slice(0, 4);
    expect(gapsOf(summary)).toEqual([15, 15, 15]);
    const entry = texts.filter(({ text }) => text.includes('Senior harbour pilot'));
    expect(gapsOf(entry)).toEqual([15.5]);
  });

  it('sets the same words as Plain, in the same order', () => {
    const words = (pages: readonly Page[]) =>
      textsIn(pages)
        .flatMap(({ text }) => text.split(/\s+/u))
        .filter((word) => word !== '');
    expect(words(classicPages())).toEqual(words(pagesIn(plain, INTER_FOR_TESTS)));
  });
});
