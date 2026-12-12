import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import type { Block, Placed, PlacedText } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import { A4, LETTER, pagesOf, type Page } from './pages';
import { plain } from './plain';
import { LINNEA } from './resume.fixture';

const { regular, bold } = INTER_FOR_TESTS;

const pagesFor = (profile: Profile): readonly Page[] => {
  const { layout, flows } = plain(profile, INTER_FOR_TESTS);
  return pagesOf(layout, flows).pages;
};

const textsOf = (placed: readonly Placed[]): PlacedText[] =>
  placed.flatMap((item) => (item.kind === 'text' ? [item] : []));

/** Each line of a page: its texts, joined, by baseline. */
const linesOf = (page: Page | undefined): string[] => {
  const lines = new Map<number, string>();
  for (const { baseline, text } of textsOf(page?.placed ?? [])) {
    lines.set(baseline, (lines.get(baseline) ?? '') + text);
  }
  return [...lines.values()];
};

const KINDS = new Map([
  [12, 'heading'],
  [9.5, 'place'],
  [10, 'body'],
]);

/** What a block is: a heading, a rule, an entry's first line, a place, body text or the header. */
const kindOf = (block: Block): string => {
  if (block.kind === 'paragraph') return KINDS.get(block.runs[0]?.size ?? 0) ?? 'header';
  return block.kind === 'ends' ? 'entry' : block.kind;
};

/** The section headings set on the pages, in order. */
const headingsOf = (pages: readonly Page[]): string[] =>
  pages.flatMap(({ placed }) =>
    textsOf(placed).flatMap(({ run, text }) =>
      run.face === bold && run.size === 12 ? [text] : [],
    ),
  );

describe('a resume set in Plain', () => {
  it('heads it with the name, the headline and the contact line, each piece linked', () => {
    const [first] = pagesFor(LINNEA);
    expect(linesOf(first).slice(0, 3)).toEqual([
      'Linnea Haverkamp',
      'Harbour pilot and deck officer',
      'linnea.haverkamp@example.com \u00B7 +46 70 123 45 67 \u00B7 Ystad, Sweden \u00B7 ' +
        'linkedin.com/in/linnea-haverkamp',
    ]);
    const links = textsOf(first?.placed ?? []).flatMap(({ run }) =>
      run.link === undefined ? [] : [run.link],
    );
    expect(links.slice(0, 3)).toEqual([
      'mailto:linnea.haverkamp@example.com',
      'tel:+46701234567',
      'https://www.linkedin.com/in/linnea-haverkamp',
    ]);
  });

  it('breaks a contact line too long for one between its details, the line ending on a detail', () => {
    const [first] = pagesFor(
      Profile.parse({
        ...LINNEA,
        contact: { ...LINNEA.contact, email: 'linnea.charlotta.haverkamp@example.com' },
        links: [
          ...LINNEA.links,
          { id: 'g', kind: 'github', url: 'https://github.com/linnea-haverkamp-lindqvist' },
        ],
      }),
    );
    expect(linesOf(first).slice(2, 4)).toEqual([
      'linnea.charlotta.haverkamp@example.com \u00B7 +46 70 123 45 67 \u00B7 Ystad, Sweden',
      'linkedin.com/in/linnea-haverkamp \u00B7 github.com/linnea-haverkamp-lindqvist',
    ]);
  });

  it('sets its sections in order under a heading and a rule, leaving out empty ones', () => {
    const pages = pagesFor(LINNEA);
    expect(headingsOf(pages)).toEqual([
      'Summary',
      'Experience',
      'Education',
      'Skills',
      'Projects',
      'Certificates',
      'Languages',
    ]);
    // A rule under each heading, across the column.
    const rules = pages.flatMap(({ placed }) => placed.filter((item) => item.kind === 'rule'));
    expect(rules).toHaveLength(7);
    for (const rule of rules) expect(rule).toMatchObject({ x: 54, width: A4.width - 108 });
    const bare = Profile.parse({ ...LINNEA, summary: '', projects: [], languages: [] });
    expect(headingsOf(pagesFor(bare))).toEqual([
      'Experience',
      'Education',
      'Skills',
      'Certificates',
    ]);
  });

  it('sets a role with its dates flush right, its place, then its highlights as a list', () => {
    const [first] = pagesFor(LINNEA);
    const texts = textsOf(first?.placed ?? []);
    const at = (text: string) => texts.find((placed) => placed.text === text);
    const role = at('Deck officer');
    const company = at(', Harbour Ferries');
    const dates = at('Apr 2019 \u2013 Aug 2023');
    expect([role?.x, role?.run.face === bold, role?.run.size]).toEqual([54, true, 10.5]);
    expect([company?.run.face === regular, company?.run.size]).toEqual([true, 10.5]);
    // Flush right on the role's line.
    expect(dates?.baseline).toBe(role?.baseline);
    expect((dates?.x ?? 0) + (dates?.width ?? 0)).toBeCloseTo(A4.width - 54, 6);
    // Its place on the next line, in the small size; each highlight 12 points in, its bullet out.
    const place = texts.find((placed) => placed.text === 'Ystad, Sweden' && placed.x === 54);
    expect(place?.run.size).toBe(9.5);
    const kept = texts.find((placed) => placed.text.startsWith('Kept the bridge watch'));
    expect(kept?.x).toBe(66);
    const bullet = texts.find(
      (placed) => placed.text === '\u2022' && placed.baseline === kept?.baseline,
    );
    expect(bullet?.x).toBe(54);
  });

  it('sets skills a line to each category, those with none last, and languages on one line', () => {
    const lines = pagesFor(LINNEA).flatMap(linesOf);
    const skills = lines.indexOf('Skills');
    expect(lines.slice(skills + 1, skills + 4)).toEqual([
      'Navigation: Pilotage, Radar navigation, Electronic charts',
      'Safety: Bridge resource management',
      'Crew training',
    ]);
    expect(lines.at(-1)).toBe('Swedish (native), English (fluent), German');
  });

  it('links a project to its address on the web, and dates a certificate flush right', () => {
    const texts = pagesFor(LINNEA).flatMap(({ placed }) => textsOf(placed));
    const project = texts.find(({ text }) => text === 'Winter boarding checklist');
    expect(project?.run.link).toBe('https://example.com/boarding-checklist');
    const certificate = texts.find(({ text }) => text.startsWith('Officer in charge'));
    expect(certificate?.run.link).toBeUndefined();
    const date = texts.find(({ text }) => text === 'Mar 2019');
    expect(date?.baseline).toBe(certificate?.baseline);
    expect((date?.x ?? 0) + (date?.width ?? 0)).toBeCloseTo(A4.width - 54, 6);
  });

  it('goes on Letter in the US and Canada, and on A4 elsewhere', () => {
    const living = (country: string) =>
      plain(
        Profile.parse({ ...LINNEA, contact: { ...LINNEA.contact, location: { country } } }),
        INTER_FOR_TESTS,
      ).layout.paper;
    expect(living('United States')).toBe(LETTER);
    expect(living('Canada')).toBe(LETTER);
    expect(living('Sweden')).toBe(A4);
  });

  it('keeps a heading with its rule and what follows, and an entry’s first lines together', () => {
    // A page breaks between two blocks only where the first isn't kept with the next. The middle
    // role has nothing under its first line, so that line goes with nothing.
    const [first, second, ...rest] = LINNEA.experience;
    const bare = { ...second, location: '', summary: '', highlights: [] };
    const profile = Profile.parse({ ...LINNEA, experience: [first, bare, ...rest] });
    const blocks = (plain(profile, INTER_FOR_TESTS).flows['main'] ?? []).filter(
      ({ kind }) => kind !== 'space',
    );
    const wrong = blocks.flatMap((block, at) => {
      const next = blocks[at + 1];
      const kind = kindOf(block);
      const follows = next === undefined ? 'nothing' : kindOf(next);
      const keep =
        kind === 'heading' ||
        kind === 'rule' ||
        ((kind === 'entry' || kind === 'place') && (follows === 'place' || follows === 'body'));
      const kept = block.kind !== 'space' && block.keepWithNext === true;
      return kept === keep ? [] : [`${kind} then ${follows}, block ${String(at)}`];
    });
    expect(wrong).toEqual([]);
  });

  it('sets nothing for a profile with nothing in it', () => {
    const empty = Profile.parse({ id: 'e', createdAt: 0, updatedAt: 0, name: 'Empty' });
    expect(pagesFor(empty)).toEqual([{ paper: A4, placed: [] }]);
  });
});
