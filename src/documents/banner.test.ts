import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { banner } from './banner';
import type { PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import { plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

const NAVY = '#1f3b57';
const WHITE = '#ffffff';

const pagesIn = (template: Sets, profile: Profile = LINNEA): readonly Page[] => {
  const { layout, flows } = template(profile, INTER_FOR_TESTS);
  const { pages, overflow } = pagesOf(layout, flows);
  expect(overflow).toEqual([]);
  return pages;
};

const textsOf = (page: Page | undefined): PlacedText[] =>
  (page?.placed ?? []).flatMap((item) => (item.kind === 'text' ? [item] : []));

const rulesOf = (page: Page | undefined): PlacedRule[] =>
  (page?.placed ?? []).flatMap((item) => (item.kind === 'rule' ? [item] : []));

/** The band: the first page's first rectangle, as deep as it reaches. */
const bandOf = (page: Page | undefined) => rulesOf(page)[0];

describe('a resume set in Banner', () => {
  it('heads the first page in white on a navy band, from its top edge to under the contact line', () => {
    const [first] = pagesIn(banner);
    const band = bandOf(first);
    expect(band).toMatchObject({ x: 0, y: 0, width: A4.width, colour: NAVY });
    const header = textsOf(first).filter(({ run }) => run.colour === WHITE);
    expect(header.map(({ text }) => text).join('')).toContain('Linnea Haverkamp');
    expect(header.map(({ text }) => text).join('')).toContain('linnea.haverkamp@example.com');
    // The name 40 points down, and the contact line's baseline well inside the band's foot.
    const contact = header.at(-1)?.baseline ?? 0;
    expect(Math.min(...header.map(({ baseline }) => baseline))).toBeGreaterThan(40);
    expect((band?.thickness ?? 0) - contact).toBeGreaterThan(24);
    expect((band?.thickness ?? 0) - contact).toBeLessThan(24 + 14);
    // Nothing else is white, and the first section starts under the band.
    const rest = textsOf(first).filter(({ run }) => run.colour !== WHITE);
    expect(Math.min(...rest.map(({ baseline }) => baseline))).toBeGreaterThan(
      (band?.thickness ?? 0) + 24,
    );
  });

  it('sets each heading and its rule in navy, the rule 1 point, and the rest in black', () => {
    const pages = pagesIn(banner);
    const headings = pages.flatMap((page) =>
      textsOf(page).filter(({ run }) => run.colour === NAVY),
    );
    expect(headings.map(({ text }) => text)).toEqual([
      'Summary',
      'Experience',
      'Education',
      'Skills',
      'Projects',
      'Certificates',
      'Languages',
    ]);
    const rules = pages.flatMap((page) => rulesOf(page)).slice(1);
    expect(rules).toHaveLength(7);
    expect(rules.every(({ colour, thickness }) => colour === NAVY && thickness === 1)).toBe(true);
    const others = pages.flatMap((page) => textsOf(page)).filter(({ run }) => !run.colour);
    expect(others.length).toBeGreaterThan(20);
  });

  it('sets the same words as Plain, in the same order', () => {
    const words = (pages: readonly Page[]) =>
      pages.flatMap((page) => textsOf(page).map(({ text }) => text)).join('');
    expect(words(pagesIn(banner))).toBe(words(pagesIn(plain)));
  });

  it('makes the band deeper for a header that wraps, and the column start lower', () => {
    const headline = Array.from({ length: 6 }, () => 'Harbour pilot and deck officer').join(', ');
    const [short] = pagesIn(banner);
    const [long] = pagesIn(banner, Profile.parse({ ...LINNEA, headline }));
    const deeper = (bandOf(long)?.thickness ?? 0) - (bandOf(short)?.thickness ?? 0);
    // Two more lines of the headline, 16 points each.
    expect(deeper).toBeCloseTo(32, 9);
    const top = (page: Page | undefined) =>
      Math.min(
        ...textsOf(page)
          .filter(({ run }) => run.colour !== WHITE)
          .map((t) => t.baseline),
      );
    expect(top(long) - top(short)).toBeCloseTo(32, 9);
  });

  it('draws no band on later pages, nor for a profile with no header', () => {
    const [, second] = pagesIn(banner);
    expect(rulesOf(second).some(({ y }) => y === 0)).toBe(false);
    const nameless = Profile.parse({ id: 'p', createdAt: 1, updatedAt: 1, name: 'P', contact: {} });
    const [only] = pagesIn(banner, Profile.parse({ ...nameless, summary: 'Deck officer.' }));
    expect(rulesOf(only).map(({ colour }) => colour)).toEqual([NAVY]);
    expect(rulesOf(only)[0]?.y).toBeGreaterThan(40);
  });
});
