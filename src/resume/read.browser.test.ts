import { commands } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { readPdf, type PdfOpener } from './pdf';
import { readResume } from './read';
import type { ResumeLine } from './text';

/** A fixture as a file, by its path from the repo root (scripts/fixtures/resumes.ts writes them). */
const fixture = async (name: string) =>
  new Blob([
    Uint8Array.from(atob(await commands.readFile(`src/resume/fixtures/${name}`, 'base64')), (c) =>
      c.charCodeAt(0),
    ),
  ]);

interface Placed {
  text: string;
  x: number;
  width: number;
}

/** A piece of text set at `x` (in points), about as wide as 10pt type makes it unless given. */
const at =
  (x: number) =>
  (text: string, width = text.length * 5): Placed => ({ text, x, width });

/**
 * A one-page PDF as pdf.js reads it: rows of pieces, 14pt apart, from the top of an A4 page, and
 * its annotations, such as links.
 */
const pageOf =
  (rows: readonly (readonly Placed[])[], annotations: readonly object[] = []): PdfOpener =>
  () => ({
    promise: Promise.resolve({
      numPages: 1,
      getPage: () =>
        Promise.resolve({
          getViewport: () => ({ width: 595 }),
          getTextContent: () =>
            Promise.resolve({
              items: rows.flatMap((row, index) =>
                row.map(({ text, x, width }) => ({
                  str: text,
                  transform: [10, 0, 0, 10, x, 780 - index * 14],
                  width,
                  height: 10,
                })),
              ),
            }),
          getAnnotations: () => Promise.resolve([...annotations]),
        }),
    }),
    destroy: () => Promise.resolve(),
  });

/** A link over a piece set at `x` on row `row`, as pdf.js gives it: its box covers the words. */
const linkOver = (url: string, row: number, x: number, width: number) => ({
  subtype: 'Link',
  url,
  rect: [x, 780 - row * 14 - 2, x + width, 780 - row * 14 + 10],
});

const SUMMARY = [
  'Operations lead for a growing logistics team.',
  'Runs the weekly planning for twelve vans.',
] as const;

const texts = (lines: readonly ResumeLine[]) => lines.map(({ text }) => text);
const headings = (lines: readonly ResumeLine[]) =>
  lines.filter(({ heading }) => heading).map(({ text }) => text);

describe('reading a PDF resume', () => {
  it('reads one column top to bottom, a role and its dates on one line with a tab', async () => {
    const lines = await readResume(await fixture('alex-rivera.pdf'));

    expect(texts(lines)).toEqual([
      'Alex Rivera',
      'alex.rivera@example.com · +1 555 0100 200 · Portland, OR · linkedin.com/in/alex-rivera-example',
      'EXPERIENCE',
      'Senior Product Designer, Parcel\t2021 to now',
      '• Led the checkout redesign, lifting completed orders by 18%',
      '• Built the design system the web and app teams share',
      'Product Designer, Tessel\t2017 to 2021',
      '• Designed the onboarding flow for new shops',
      'EDUCATION',
      'B.A. Design, Example State University\t2010 to 2014',
      'SKILLS',
      'Figma, prototyping, user research, design systems',
    ]);
    expect(headings(lines)).toEqual(['Alex Rivera', 'EXPERIENCE', 'EDUCATION', 'SKILLS']);
  });

  it('reads two columns as the header, then the sidebar, then the main column', async () => {
    const lines = await readResume(await fixture('sam-okoro.pdf'));

    expect(texts(lines)).toEqual([
      'Sam Okoro',
      'Data Analyst',
      'CONTACT',
      'sam.okoro@example.com',
      '+234 800 000 0000',
      'Lagos, Nigeria',
      'SKILLS',
      'SQL',
      'Python',
      'Tableau',
      'LANGUAGES',
      'English, Yoruba',
      'SUMMARY',
      'Analyst who turns messy sales data into weekly decisions for retail',
      'teams.',
      'EXPERIENCE',
      'Data Analyst, Bolu Stores\t2020 to now',
      '• Built the weekly sales dashboard used by 40 store managers',
      '• Cut the monthly report from three days to one',
      'EDUCATION',
      'B.Sc. Statistics, Example University\t2015 to 2019',
    ]);
    expect(headings(lines)).toEqual([
      'Sam Okoro',
      'CONTACT',
      'SKILLS',
      'LANGUAGES',
      'SUMMARY',
      'EXPERIENCE',
      'EDUCATION',
    ]);
  });
});

describe('reading a PDF resume, band by band', () => {
  it('keeps a line across both columns where it sits, between the columns above and below it', async () => {
    const lines = await readResume(await fixture('kofi-mensah.pdf'));

    expect(texts(lines)).toEqual([
      'Kofi Mensah',
      'CONTACT',
      'kofi.mensah@example.com',
      '+233 20 000 0000',
      'Accra, Ghana',
      'SUMMARY',
      'Operations lead for a growing logistics team.',
      'Runs the weekly planning for twelve vans.',
      'Trains every new dispatcher.',
      'Open to operations roles in Accra, Kumasi and remote teams across West Africa.',
      'SKILLS',
      'Route planning',
      'Excel',
      'Hiring',
      'EXPERIENCE',
      'Operations Lead, Swift Parcels',
      'Dispatcher, Swift Parcels',
      'Driver, Swift Parcels',
    ]);
  });

  it('reads the columns under a summary across the page, and a footer below them', async () => {
    // Three rows of 21 cross the gap between the columns.
    const left = at(40);
    const right = at(330);
    const contact = at(420);
    const summary = [
      'Architect who designs schools and clinics for growing towns, from the first sketch',
      'to the last site visit, and leads small teams through planning approval.',
    ];
    const footer = 'Drawings and models can be seen at the studio, by appointment only.';
    const lines = await readPdf(
      new Uint8Array(),
      pageOf([
        [left('Ada Okafor'), contact('Lagos, Nigeria')],
        [contact('+234 800 000 0001')],
        [contact('ada.okafor@example.com')],
        [left(summary[0] ?? '', 460)],
        [left(summary[1] ?? '', 420)],
        [left('EXPERIENCE'), right('EDUCATION')],
        [left('Project Architect'), right('B.Sc. Architecture')],
        [left('Studio Kola'), right('University of Lagos')],
        [left('2019 - Present'), right('2017')],
        [left('Led the design of four primary schools.')],
        [left('Ran the site visits for each of them.'), right('SKILLS')],
        [left('Junior Architect'), right('Revit, AutoCAD, SketchUp')],
        [left('Studio Kola'), right('Site planning')],
        [left('2016 - 2019'), right('Planning approval')],
        [left('Drew the plans for a clinic.')],
        [left('Built the models for every client meeting.'), right('LANGUAGES')],
        [left('Drafter'), right('Swahili')],
        [left('Studio Kola'), right('Yoruba')],
        [left('2015 - 2016')],
        [left('Kept the drawing register.')],
        [left(footer, 380)],
      ]),
    );

    expect(texts(lines)).toEqual([
      'Ada Okafor',
      'Lagos, Nigeria',
      '+234 800 000 0001',
      'ada.okafor@example.com',
      ...summary,
      'EXPERIENCE',
      'Project Architect',
      'Studio Kola',
      '2019 - Present',
      'Led the design of four primary schools.',
      'Ran the site visits for each of them.',
      'Junior Architect',
      'Studio Kola',
      '2016 - 2019',
      'Drew the plans for a clinic.',
      'Built the models for every client meeting.',
      'Drafter',
      'Studio Kola',
      '2015 - 2016',
      'Kept the drawing register.',
      'EDUCATION',
      'B.Sc. Architecture',
      'University of Lagos',
      '2017',
      'SKILLS',
      'Revit, AutoCAD, SketchUp',
      'Site planning',
      'Planning approval',
      'LANGUAGES',
      'Swahili',
      'Yoruba',
      footer,
    ]);
  });

  it("keeps the addresses of the links over a line's words, left to right", async () => {
    const left = at(51);
    const lines = await readPdf(
      new Uint8Array(),
      pageOf(
        [[left('Ada Okafor')], [left('LinkedIn · Email · Portfolio', 140)], [left('SUMMARY')]],
        [
          linkOver('mailto:ada@example.com', 1, 101, 25),
          linkOver('https://linkedin.com/in/ada-example', 1, 51, 40),
          // One whose box covers no words, and one that isn't a link.
          linkOver('https://example.com/nowhere', 9, 51, 40),
          { subtype: 'Text', rect: [51, 760, 91, 772] },
        ],
      ),
    );

    expect(lines.map(({ links }) => links)).toEqual([
      undefined,
      ['https://linkedin.com/in/ada-example', 'mailto:ada@example.com'],
      undefined,
    ]);
  });

  it("reads a page whose links can't be read, as its text", async () => {
    const opener: PdfOpener = (source) => {
      const task = pageOf([[at(51)('Ada Okafor')]])(source);
      return {
        ...task,
        promise: task.promise.then((document) => ({
          ...document,
          getPage: (number: number) =>
            document.getPage(number).then((page) => ({
              ...page,
              getAnnotations: () => Promise.reject(new Error('Bad annotation')),
            })),
        })),
      };
    };

    expect(texts(await readPdf(new Uint8Array(), opener))).toEqual(['Ada Okafor']);
  });

  it("leaves out a page's number at its top or its foot, and keeps a number anywhere else", async () => {
    const left = at(51);
    for (const number of ['Page 1', 'Page 1 of 2', '1 / 2', '1']) {
      const lines = await readPdf(
        new Uint8Array(),
        pageOf([
          [left(number)],
          [left('Dispatcher, Swift Parcels')],
          [left('Route planning')],
          [left('3')],
          [left('Trains every new dispatcher.')],
          [left(number)],
        ]),
      );

      expect(texts(lines)).toEqual([
        'Dispatcher, Swift Parcels',
        'Route planning',
        '3',
        'Trains every new dispatcher.',
      ]);
    }
  });

  it('keeps a sidebar line that reaches into the gap between the columns with its column', async () => {
    const side = at(51);
    const main = at(230);
    const lines = await readPdf(
      new Uint8Array(),
      pageOf([
        [side('CONTACT'), main('SUMMARY')],
        [side('linkedin.com/in/kofi-mensah-operations', 160), main(SUMMARY[0])],
        [side('+233 20 000 0000'), main(SUMMARY[1])],
        [side('Accra, Ghana'), main('Trains every new dispatcher.')],
        [side('SKILLS'), main('EXPERIENCE')],
        [side('Route planning'), main('Operations Lead, Swift Parcels')],
        [side('Excel')],
        [side('Hiring')],
        [main('Dispatcher, Swift Parcels')],
        [main('Driver, Swift Parcels')],
      ]),
    );

    expect(texts(lines)).toEqual([
      'CONTACT',
      'linkedin.com/in/kofi-mensah-operations',
      '+233 20 000 0000',
      'Accra, Ghana',
      'SKILLS',
      'Route planning',
      'Excel',
      'Hiring',
      'SUMMARY',
      ...SUMMARY,
      'Trains every new dispatcher.',
      'EXPERIENCE',
      'Operations Lead, Swift Parcels',
      'Dispatcher, Swift Parcels',
      'Driver, Swift Parcels',
    ]);
  });

  it('says a PDF with a broken page is damaged, in words for the person', async () => {
    const brokenPage: PdfOpener = () => ({
      promise: Promise.resolve({
        numPages: 2,
        getPage: () => Promise.reject(new Error('Bad XRef entry')),
      }),
      destroy: () => Promise.resolve(),
    });

    await expect(readPdf(new Uint8Array(), brokenPage)).rejects.toMatchObject({
      problem: 'unreadable',
      message: 'fillfree couldn’t open that PDF. It may be damaged.',
      code: 'E403',
    });
  });
});

describe('a PDF with a password', () => {
  it('says it’s locked, which its owner can change, not that it’s damaged', async () => {
    await expect(readResume(await fixture('locked.pdf'))).rejects.toMatchObject({
      problem: 'unreadable',
      code: 'E411',
    });
  });
});

describe('reading any resume file', () => {
  it('reads a Word file through the same door, by its first bytes rather than its name', async () => {
    expect(texts(await readResume(await fixture('mei-tanaka.docx')))[0]).toBe('Mei Tanaka');
  });

  it('says what went wrong with a file it cannot use, in words for the person', async () => {
    await expect(readResume(await fixture('scan.pdf'))).rejects.toMatchObject({
      problem: 'empty',
      message:
        'That PDF has no text fillfree can read. It may be a scan; one saved from a document works.',
      code: 'E404',
    });
    await expect(readResume(new Blob(['%PDF-1.7 and nothing else']))).rejects.toMatchObject({
      problem: 'unreadable',
      code: 'E403',
    });
    // Notes, and a Word file from before .docx: neither is a resume fillfree can read.
    for (const file of [
      new Blob(['my resume']),
      new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]),
    ]) {
      await expect(readResume(file)).rejects.toMatchObject({
        problem: 'unsupported',
        message:
          'fillfree reads a PDF or a Word (.docx) file. Save your resume as one, then try again.',
        // A file of a kind fillfree doesn't read is the person's to change: no code.
        code: undefined,
      });
    }
  });
});
