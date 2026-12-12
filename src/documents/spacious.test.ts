import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import type { Block, PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import { partsOf, plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { SPACIOUS, spacious } from './spacious';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const pagesIn = (template: Sets, profile: Profile = LINNEA): readonly Page[] => {
  const { layout, flows } = template(profile, INTER_FOR_TESTS);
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

/** A resume with little on it yet: one role, one school, a few skills. */
const SHORT = Profile.parse({
  ...LINNEA,
  experience: LINNEA.experience.slice(0, 1),
  projects: [],
  certifications: [],
});

describe('a resume set in Spacious', () => {
  it('sets everything inside 60 points at the sides and 56 at the top and foot', () => {
    const pages = pagesIn(spacious);
    const texts = textsIn(pages);
    expect(Math.min(...texts.map(({ x }) => x))).toBe(60);
    expect(Math.max(...texts.map(({ x, width }) => x + width))).toBeLessThanOrEqual(
      A4.width - 60 + 1e-6,
    );
    expect(rulesIn(pages)).toHaveLength(7);
    for (const { x, width } of rulesIn(pages)) {
      expect([x, width]).toEqual([60, A4.width - 120]);
    }
    const name = find(pages, 'Linnea Haverkamp');
    expect(name.baseline).toBeGreaterThan(56);
    expect(name.baseline).toBeLessThan(56 + 34);
    for (const page of pages) {
      const baselines = textsIn([page]).map(({ baseline }) => baseline);
      expect(Math.max(...baselines)).toBeLessThan(A4.height - 56);
    }
  });

  it('sets its text at Spacious’s sizes', () => {
    const pages = pagesIn(spacious);
    const sizeOf = (text: string) => find(pages, text).run.size;
    expect(sizeOf('Linnea Haverkamp')).toBe(28);
    expect(sizeOf('Harbour pilot and deck officer')).toBe(12.5);
    expect(sizeOf('linnea.haverkamp@example.com')).toBe(10);
    expect(sizeOf('Experience')).toBe(13);
    expect(sizeOf(LINNEA.experience[0]?.title ?? '')).toBe(11.5);
    expect(sizeOf(LINNEA.experience[0]?.location ?? '')).toBe(10);
    expect(sizeOf(LINNEA.summary.slice(0, 20))).toBe(11);
  });

  it('leaves 26 points above each section’s heading and 14 between entries', () => {
    const { body } = partsOf(LINNEA, INTER_FOR_TESTS, SPACIOUS);
    /** What comes before each block `which` picks: a space's height, or another block's kind. */
    const before = (which: (block: Block) => boolean) =>
      body.flatMap((block, at) => {
        if (!which(block)) return [];
        const previous = body[at - 1];
        return [previous?.kind === 'space' ? previous.height : previous?.kind];
      });
    const headings = before(
      (block) => block.kind === 'paragraph' && block.runs[0]?.size === SPACIOUS.type.heading.size,
    );
    expect(headings).toEqual([26, 26, 26, 26, 26, 26, 26]);
    // Each section's first entry under its rule; the next roles 14 below the one before.
    expect(before((block) => block.kind === 'ends')).toEqual([7, 14, 14, 7, 7, 7, 'ends']);
  });

  it('fills more of its page than Plain with a short resume', () => {
    const lowest = (pages: readonly Page[]) =>
      Math.max(...textsIn(pages).map(({ baseline }) => baseline));
    const [plainPages, spaciousPages] = [pagesIn(plain, SHORT), pagesIn(spacious, SHORT)];
    expect([plainPages.length, spaciousPages.length]).toEqual([1, 1]);
    // An inch further down the page, on the same one page.
    expect(lowest(spaciousPages)).toBeGreaterThan(lowest(plainPages) + 72);
  });

  it('sets the same words as Plain, in the same order', () => {
    // Without the " · " between contact details: its wider contact line wraps, leaving one out.
    const words = (pages: readonly Page[]) =>
      textsIn(pages)
        .flatMap(({ text }) => text.split(/\s+/u))
        .filter((word) => word !== '' && word !== '\u00B7');
    expect(words(pagesIn(spacious))).toEqual(words(pagesIn(plain)));
  });
});
