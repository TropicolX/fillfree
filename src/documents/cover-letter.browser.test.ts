import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { describe, expect, it } from 'vitest';
import { setLetter, type LetterText } from './cover-letter';
import { INTER_FOR_TESTS } from './inter.fixture';
import { pagesOf } from './pages';
import { pdfOf } from './pdf';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import { TEMPLATE_IDS } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

GlobalWorkerOptions.workerSrc = worker;

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };

const LETTER: LetterText = {
  date: '12 December 2026',
  to: ['Practice Studio', 'Leeds'],
  greeting: 'Dear hiring team at Practice Studio,',
  paragraphs: [
    'I’d like to apply for the Transport Planner role in Leeds, where the posting asks for ' +
      'someone who can keep a fleet running when a day goes wrong.',
    'At Northwind Freight I plan delivery routes for 40 drivers across three depots, and when ' +
      'the Hull depot flooded I moved every route to the other two in one night.',
    'I’d be glad to talk about the role.',
  ],
  signOff: 'Kind regards,',
  name: 'Linnea Haverkamp',
};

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

describe.each(TEMPLATE_IDS.map((id) => [TEMPLATES[id].name, id] as const))(
  'a cover letter in %s, as a PDF',
  (_, id) => {
    it('holds its letterhead, then each of its parts in the order it reads', async () => {
      const { layout, flows } = setLetter(id, LINNEA, LETTER, FACES);
      const text = await textOf(await pdfOf(pagesOf(layout, flows).pages));
      // Each part by its first words, as a paragraph's lines are each a piece of text.
      const starts = [
        'Linnea Haverkamp',
        'linnea.haverkamp@example.com',
        LETTER.date,
        ...LETTER.to,
        LETTER.greeting,
        ...LETTER.paragraphs.map((words) => words.split(' ').slice(0, 4).join(' ')),
        LETTER.signOff,
        LETTER.name,
      ];
      let from = 0;
      const found = starts.map((start) => {
        const at = text.indexOf(start, from);
        from = at < 0 ? from : at + start.length;
        return at >= 0;
      });
      expect(found).toEqual(starts.map(() => true));
    });
  },
);
