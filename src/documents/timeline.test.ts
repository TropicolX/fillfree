import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import type { PlacedRule, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, pagesOf, type Page } from './pages';
import { plain, type Faces, type SetResume } from './plain';
import { LINNEA } from './resume.fixture';
import { timeline } from './timeline';

/** A template, or Plain, as it sets a profile in one typeface's faces. */
type Sets = (profile: Profile, faces: Faces) => SetResume;

/** The frame's left edge, and where each section's text starts. */
const EDGE = 54;
const TEXT = EDGE + 112;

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

/** The text placed with `text`'s first part, and where. */
const find = (pages: readonly Page[], text: string): PlacedText => {
  const found = textsIn(pages).find((placed) => placed.text.startsWith(text));
  if (found === undefined) throw new Error(`${text} isn't set`);
  return found;
};

/** The texts on the same line as `text`, in the order they're placed. */
const lineOf = (pages: readonly Page[], text: string): [string, number][] => {
  const { baseline } = find(pages, text);
  return textsIn(pages)
    .filter((placed) => placed.baseline === baseline)
    .map((placed) => [placed.text, placed.x]);
};

describe('a resume set in Timeline', () => {
  it('sets each entry’s dates in the column, level with its first line, the entry beside them', () => {
    const pages = pagesIn(timeline);
    expect(lineOf(pages, 'Harbour pilot (trainee)')).toEqual([
      ['Sep 2023 – Present', EDGE],
      ['Harbour pilot (trainee)', TEXT],
      [', Ystad Pilot Station', expect.any(Number)],
    ]);
    // A date in 9.5 points beside a role in 10.5, on one baseline.
    expect(find(pages, 'Sep 2023').run.size).toBe(9.5);
    expect(lineOf(pages, 'BSc, Nautical Science')[0]).toEqual(['2013 – 2016', EDGE]);
    expect(lineOf(pages, 'Officer in charge')[0]).toEqual(['Mar 2019', EDGE]);
    // Its place, summary and highlights are in from the column too, bullets 12 points left.
    expect(find(pages, 'Gothenburg, Sweden').x).toBe(TEXT);
    expect(find(pages, 'Second officer').x).toBe(TEXT);
    expect(lineOf(pages, 'Brought 140 vessels')).toEqual([
      ['•', TEXT],
      ['Brought 140 vessels into Ystad under supervision, up to 200 m in length.', TEXT + 12],
    ]);
  });

  it('sets the dates alone in the column for an entry with no name, as Plain sets them alone', () => {
    const nameless: Profile = {
      ...LINNEA,
      experience: LINNEA.experience.map((role, at) =>
        at === 0 ? { ...role, title: '', company: '' } : role,
      ),
      education: LINNEA.education.map((school) => ({
        ...school,
        institution: '',
        degree: '',
        field: '',
      })),
    };
    const pages = pagesIn(timeline, nameless);
    expect(lineOf(pages, 'Sep 2023 – Present')).toEqual([['Sep 2023 – Present', EDGE]]);
    expect(lineOf(pages, '2013 – 2016')).toEqual([['2013 – 2016', EDGE]]);
    // What's under the entry is still beside the column.
    expect(find(pages, 'Brought 140 vessels').x).toBe(TEXT + 12);
    expect(lineOf(pagesIn(plain, nameless), 'Sep 2023 – Present')).toHaveLength(1);
  });

  it('sets every section’s text in from the column, its heading and rule across the frame', () => {
    const pages = pagesIn(timeline);
    expect(find(pages, 'Deck officer with eight years').x).toBe(TEXT);
    expect(find(pages, 'Swedish (native)').x).toBe(TEXT);
    for (const heading of ['Summary', 'Experience', 'Skills', 'Languages']) {
      expect(lineOf(pages, heading)).toEqual([[heading, EDGE]]);
    }
    const rules = rulesIn(pages);
    expect(rules).toHaveLength(7);
    expect(rules.every(({ x, width }) => x === EDGE && width === A4.width - 2 * EDGE)).toBe(true);
  });

  it('names each skill category in the column, a long name broken in it, the rest first', () => {
    const profile = Profile.parse({
      ...LINNEA,
      skills: [
        ...LINNEA.skills,
        { id: 'k9', name: 'Mooring', category: 'Navigation and seamanship in ice' },
      ],
    });
    const pages = pagesIn(timeline, profile);
    expect(lineOf(pages, 'Pilotage')).toEqual([
      ['Navigation', EDGE],
      ['Pilotage, Radar navigation, Electronic charts', TEXT],
    ]);
    expect(lineOf(pages, 'Mooring')).toEqual([
      ['Navigation and', EDGE],
      ['Mooring', TEXT],
    ]);
    const after = find(pages, 'Mooring').baseline;
    expect(find(pages, 'seamanship in ice')).toMatchObject({ x: EDGE, baseline: after + 14 });
    // Skills with no category come first, beside nothing: under a category they'd read as its.
    expect(lineOf(pages, 'Crew training')).toEqual([['Crew training', TEXT]]);
    expect(find(pages, 'Crew training').baseline).toBeLessThan(find(pages, 'Pilotage').baseline);
    // With no categories at all, one line of them.
    const loose = Profile.parse({
      ...LINNEA,
      skills: LINNEA.skills.map((skill) => ({ ...skill, category: '' })),
    });
    const looseSet = pagesIn(timeline, loose);
    expect(lineOf(looseSet, 'Pilotage')).toEqual([[expect.stringMatching(/^Pilotage, /u), TEXT]]);
  });

  it('sets the same words as Plain, each entry’s dates before it', () => {
    const words = (pages: readonly Page[]) =>
      textsIn(pages)
        .flatMap(({ text }) => text.split(/[\s,:]+/u))
        .filter((word) => word !== '')
        .sort();
    expect(words(pagesIn(timeline))).toEqual(words(pagesIn(plain)));
  });
});
