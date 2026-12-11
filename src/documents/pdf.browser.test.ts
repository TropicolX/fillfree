import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { describe, expect, it } from 'vitest';
import { readPdf } from '../resume/pdf';
import { flow, type Block } from './flow';
import { widthOf } from './fonts';
import { INTER_FOR_TESTS } from './inter.fixture';
import type { Run } from './lines';
import { A4, pagesOf, type Layout, type Page } from './pages';
import { pdfOf } from './pdf';

GlobalWorkerOptions.workerSrc = worker;

const { regular, bold } = INTER_FOR_TESTS;

const run = (text: string, face = regular, size = 10): Run => ({ text, face, size });

const paragraph = (text: string, face = regular, size = 10): Block => ({
  kind: 'paragraph',
  runs: [run(text, face, size)],
  leading: size * 1.4,
});

const heading = (text: string): Block => ({
  kind: 'paragraph',
  runs: [run(text, bold, 12)],
  leading: 18,
  keepWithNext: true,
});

const ends = (start: string, end: string): Block => ({
  kind: 'ends',
  start: [run(start, bold)],
  end: [run(end)],
  leading: 14,
});

const EMAIL = 'linnea.haverkamp@example.com';
const PHONE = '+46 70 123 45 67';
const LINK = 'linkedin.com/in/linnea-haverkamp';

/** A resume of made-up details: a header across the top, a main column and a side one. */
const resume = (): readonly Page[] => {
  const layout: Layout = {
    paper: A4,
    first: {
      header: { x: 56, y: 48, width: 483, height: 72 },
      main: { x: 56, y: 132, width: 320, height: 660 },
      side: { x: 396, y: 132, width: 143, height: 660 },
    },
    rest: {
      main: { x: 56, y: 48, width: 320, height: 744 },
      side: { x: 396, y: 48, width: 143, height: 744 },
    },
  };
  const { pages } = pagesOf(layout, {
    header: [
      paragraph('Linnea Haverkamp', bold, 20),
      paragraph(`${EMAIL} · ${PHONE} · Ystad, Sweden`),
      paragraph(LINK),
    ],
    main: [
      heading('Experience'),
      ends('Deck officer, Harbour Ferries', '2019 – 2024'),
      paragraph(
        'Kept the bridge watch on the Ystad crossing, four sailings a day, in all weathers.',
      ),
      { kind: 'space', height: 10 },
      heading('Education'),
      ends('BSc Nautical Science, Ystad School of Seamanship', '2015 – 2019'),
    ],
    side: [heading('Skills'), paragraph('Pilotage'), paragraph('Radar navigation')],
  });
  return pages;
};

/** Each page's text as pdf.js reads it, in the order the PDF holds it. */
const itemsOf = async (bytes: Uint8Array): Promise<TextItem[][]> => {
  const task = getDocument({ data: bytes.slice() });
  try {
    const document = await task.promise;
    const pages: TextItem[][] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent();
      pages.push(items.filter((item): item is TextItem => 'str' in item && item.str !== ''));
    }
    return pages;
  } finally {
    await task.destroy();
  }
};

describe('a document’s PDF as it reads back', () => {
  it('has each run where the layout put it, as wide as it was measured', async () => {
    const pages = resume();
    const [items = []] = await itemsOf(await pdfOf(pages));
    const placed = (pages[0]?.placed ?? []).flatMap((item) => (item.kind === 'text' ? [item] : []));
    // pdf.js reads a wide gap in a line, as between a role and its dates, as a space of its own.
    const written = items.filter(({ str }) => str.trim() !== '');
    expect(written.map(({ str }) => str)).toEqual(placed.map(({ text }) => text));
    written.forEach((item, at) => {
      const { x = 0, baseline = 0, width = 0 } = placed[at] ?? {};
      expect(item.transform[4]).toBeCloseTo(x, 2);
      expect(item.transform[5]).toBeCloseTo(A4.height - baseline, 2);
      expect(item.width).toBeCloseTo(width, 2);
    });
  });

  it('moves on from a character it has no glyph for as far as the layout measured', async () => {
    // Each prints as the font's mark for a missing glyph, 1,344 of Inter's 2,048 units wide.
    const line = 'Ystad \u2605 pilot \u738B\u6E2F station';
    const width = widthOf(regular, line, 10);
    const page: Page = {
      paper: A4,
      placed: [{ kind: 'text', run: run(line), text: line, x: 56, baseline: 60, width }],
    };
    const [items = []] = await itemsOf(await pdfOf([page]));
    const last = items.at(-1);
    expect(last?.str.endsWith('station')).toBe(true);
    const left = (last?.transform[4] ?? 0) as number;
    expect(left + (last?.width ?? 0)).toBeCloseTo(56 + width, 2);
  });

  it('reads each character back as written, from any of a face’s files or a stand-in', async () => {
    const hyphen = String.fromCodePoint(0x2011);
    const line = `Łukasz Nguyễn, Αθήνα, Москва, co${hyphen}founder`;
    const page: Page = {
      paper: A4,
      placed: [{ kind: 'text', run: run(line), text: line, x: 56, baseline: 60, width: 0 }],
    };
    const [items = []] = await itemsOf(await pdfOf([page]));
    expect(items.map(({ str }) => str).join('')).toBe('Łukasz Nguyễn, Αθήνα, Москва, co-founder');
  });

  it('opens each link from over its words, as fillfree’s resume reader finds them', async () => {
    const email = `mailto:${EMAIL}`;
    const link = `https://${LINK}`;
    const contact: Block = {
      kind: 'paragraph',
      runs: [{ ...run('Email'), link: email }, run(' · '), { ...run('LinkedIn'), link }],
      leading: 14,
    };
    const [placed = []] = flow([contact], () => ({ x: 56, y: 48, width: 483, height: 700 }));
    const [line] = await readPdf(await pdfOf([{ paper: A4, placed }]));
    expect(line).toMatchObject({ text: 'Email · LinkedIn', links: [email, link] });
  });

  it('keeps sections in order and contact details whole, as an ATS reads them', async () => {
    const bytes = await pdfOf(resume());
    // A basic parse: the text in the order the PDF holds it.
    const [items = []] = await itemsOf(bytes);
    const text = items.map(({ str }) => str).join('\n');
    for (const detail of [EMAIL, PHONE, LINK]) expect(text).toContain(detail);
    const order = [
      'Linnea Haverkamp',
      EMAIL,
      'Experience',
      'Deck officer, Harbour Ferries',
      '2019 – 2024',
      'Education',
      'BSc Nautical Science',
      'Skills',
      'Radar navigation',
    ].map((words) => text.indexOf(words));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
