import { getDocument } from 'pdfjs-dist';
import { describe, expect, it } from 'vitest';
import { readDocx } from '../resume/docx';
import { parseResume, sectionsOf } from '../resume/parse';
import { readPdf } from '../resume/pdf';
import type { ResumeLine } from '../resume/text';
import { docxOf } from './docx';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf } from './pages';
import { pdfOf } from './pdf';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { TEMPLATE_IDS } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

/** Every template, by name, so one added is read back too. */
const NAMED = TEMPLATE_IDS.map((id) => [TEMPLATES[id].name, TEMPLATES[id]] as const);

/** Each typeface's faces, for every template to be set in its own. */
const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

/** The PDF's text in the order it holds it, page after page, as a basic ATS parse reads it. */
const textOf = async (bytes: Uint8Array): Promise<string> => {
  const task = getDocument({ data: bytes.slice() });
  try {
    const document = await task.promise;
    const texts: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent();
      for (const item of items) if ('str' in item) texts.push(item.str);
    }
    return texts.join('\n');
  } finally {
    await task.destroy();
  }
};

/** Each section as fillfree's reader names it, in order. */
const KINDS = [
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
  'languages',
];

const SECTIONS = [
  'Summary',
  'Experience',
  'Education',
  'Skills',
  'Projects',
  'Certificates',
  'Languages',
];

/**
 * Each role, school, certificate and language in `lines` as the profile has them, whichever side
 * of an entry its dates are on, and no skill left out.
 */
function expectReadsBack(lines: readonly ResumeLine[]) {
  const { profile } = parseResume(lines);
  expect(profile.headline).toBe(LINNEA.headline);
  /** A role as it reads: title, company, place and dates. */
  const role = (each: {
    title: string;
    company: string;
    location?: string;
    start?: string | null;
    end?: string | null;
  }) => [each.title, each.company, each.location ?? '', each.start ?? null, each.end ?? null];
  expect(profile.experience?.map(role)).toEqual(LINNEA.experience.map(role));
  /**
   * A degree as it reads: the degree, the field and school's words together (the reader doesn't
   * yet tell "Nautical Science" from the school after it), and the dates.
   */
  const school = (each: {
    institution: string;
    degree?: string;
    field?: string;
    start?: string | null;
    end?: string | null;
  }) => [
    each.degree ?? '',
    [each.field, each.institution].filter((part) => part !== undefined && part !== '').join(', '),
    each.start ?? null,
    each.end ?? null,
  ];
  expect(profile.education?.map(school)).toEqual(LINNEA.education.map(school));
  expect(profile.certifications?.map(({ name, date }) => [name, date])).toEqual(
    LINNEA.certifications.map(({ name, date }) => [name, date]),
  );
  expect(profile.languages?.map(({ name }) => name)).toEqual(
    LINNEA.languages.map(({ name }) => name),
  );
  const skills = new Set(profile.skills?.map(({ name }) => name));
  expect(LINNEA.skills.filter(({ name }) => !skills.has(name))).toEqual([]);
}

describe.each(NAMED)('a resume in %s, as an ATS reads it', (_, template) => {
  /** Linnea's resume in the template, as a PDF. */
  const pdf = async () => {
    const { layout, flows } = template.set(LINNEA, FACES);
    return pdfOf(pagesOf(layout, flows).pages);
  };

  it('keeps its sections in order and its contact details whole, in the PDF’s order', async () => {
    const text = await textOf(await pdf());
    for (const detail of [
      'linnea.haverkamp@example.com',
      '+46 70 123 45 67',
      'linkedin.com/in/linnea-haverkamp',
    ]) {
      expect(text).toContain(detail);
    }
    // A section is found whatever its heading's case, as an ATS finds it: Capitals sets them in
    // capitals.
    const order = ['Linnea Haverkamp', ...SECTIONS].map((words) =>
      text.toLowerCase().indexOf(`${words.toLowerCase()}\n`),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('reads back in fillfree’s own resume reader: headings, entries, skills and links', async () => {
    const lines = await readPdf(await pdf());
    // The reader opens a section on its heading's words, whatever their size or case, and the name
    // is set large enough to read as a heading in every template.
    expect(lines.find(({ heading }) => heading)?.text).toBe('Linnea Haverkamp');
    expect(sectionsOf(lines).sections.map(({ kind }) => kind)).toEqual(KINDS);
    const texts = lines.map(({ text }) => text);
    expect(texts).toContain('\u2022 Trained 12 new deck cadets on radar and electronic charts.');
    expectReadsBack(lines);
    // The contact line's links, on as many lines as it takes before the first section.
    const contact = lines.slice(
      lines.findIndex(({ text }) => text.startsWith('linnea.haverkamp@example.com')),
      lines.findIndex(({ text }) => text.toLowerCase() === 'summary'),
    );
    expect(contact.flatMap(({ links }) => links)).toEqual([
      'mailto:linnea.haverkamp@example.com',
      'tel:+46701234567',
      'https://www.linkedin.com/in/linnea-haverkamp',
    ]);
  });

  it('reads back from its Word file, its name and headings marked by their styles', async () => {
    const lines = await readDocx(await docxOf(template.set(LINNEA, FACES), FACES));
    const headings = lines.filter(({ heading }) => heading).map(({ text }) => text.toLowerCase());
    expect(headings).toEqual(['Linnea Haverkamp', ...SECTIONS].map((words) => words.toLowerCase()));
    expect(sectionsOf(lines).sections.map(({ kind }) => kind)).toEqual(KINDS);
    const text = lines.map((line) => line.text).join('\n');
    for (const detail of [
      'linnea.haverkamp@example.com',
      '+46 70 123 45 67',
      'linkedin.com/in/linnea-haverkamp',
    ]) {
      expect(text).toContain(detail);
    }
    expectReadsBack(lines);
  });
});
