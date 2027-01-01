import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ERRORS } from '../errors/errors';
import { ResumeError, type ResumeLine } from './text';

GlobalWorkerOptions.workerSrc = worker;

/** A run of text on a page, where pdf.js put it (PDF space: y grows upwards). */
interface Piece {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

/** Pieces sharing a baseline, left to right. */
type Row = Piece[];

/** A link on a page: where it goes, and the box it covers (PDF space: x1, y1, x2, y2). */
interface Link {
  url: string;
  rect: readonly number[];
}

/** What reading takes from pdf.js; tests pass a document that fails part way. */
export type PdfOpener = (source: { data: Uint8Array }) => {
  promise: Promise<{
    numPages: number;
    getPage(number: number): Promise<{
      getViewport(options: { scale: number }): { width: number };
      getTextContent(): Promise<{ items: object[] }>;
      getAnnotations(): Promise<object[]>;
    }>;
  }>;
  destroy(): Promise<void>;
};

/**
 * A PDF resume's lines (SPEC 4.2), in reading order. Pages go one after another; on a page laid out
 * in two columns (a sidebar beside the main column), the left column comes before the right, and a
 * line across both, such as a header, keeps its place between them. A wide gap inside a line
 * becomes a tab, as between a role and its dates. PDFs say nothing reliable about bold, so `bold`
 * is false; headings are told by their size. A line keeps the addresses of the links over its
 * words, as "LinkedIn" or "Email" set as links hold theirs. A damaged PDF, or one with no text, is
 * refused in words for the person.
 */
export async function readPdf(
  file: Uint8Array,
  open: PdfOpener = getDocument,
): Promise<ResumeLine[]> {
  const task = open({ data: file });
  try {
    const pages: { width: number; items: object[]; links: Link[] }[] = [];
    try {
      const document = await task.promise;
      for (let number = 1; number <= document.numPages; number++) {
        const page = await document.getPage(number);
        const { width } = page.getViewport({ scale: 1 });
        const items = (await page.getTextContent()).items;
        // Links only add to what the text says, so a page whose links can't be read still reads.
        const links = await page.getAnnotations().then(linksOf, () => []);
        pages.push({ width, items, links });
      }
    } catch (error) {
      // One that asks for a password, one that won't open, or a page in it that's broken.
      const isLocked = error instanceof Error && error.name === 'PasswordException';
      throw new ResumeError('unreadable', isLocked ? ERRORS.pdfLocked : ERRORS.pdfUnopened);
    }
    const rows = pages.flatMap(({ width, items, links }) =>
      readingOrder(withoutPageNumber(rowsOf(items.filter(isText).map(pieceOf))), width).map(
        (row) => ({
          row,
          links: linksOver(row, links),
        }),
      ),
    );
    if (rows.length === 0) {
      throw new ResumeError('empty', ERRORS.pdfNoText);
    }
    return linesOf(rows);
  } finally {
    await task.destroy();
  }
}

const isText = (item: object): item is TextItem => 'str' in item;

/** A page's links that go somewhere: a web address, or an email's "mailto:". */
const linksOf = (annotations: readonly object[]): Link[] =>
  annotations.flatMap((annotation) => {
    const { subtype, url, rect } = annotation as {
      subtype?: unknown;
      url?: unknown;
      rect?: unknown;
    };
    return subtype === 'Link' && typeof url === 'string' && Array.isArray(rect)
      ? [{ url, rect: rect.map(Number) }]
      : [];
  });

/** The addresses of the links over a row's words, left to right. */
function linksOver(row: Row, links: readonly Link[]): string[] {
  return links
    .filter(({ rect: [x1 = 0, y1 = 0, x2 = 0, y2 = 0] }) =>
      row.some(
        ({ x, y, width, size }) => y + size * 0.3 >= y1 && y <= y2 && x < x2 && x + width > x1,
      ),
    )
    .sort((a, b) => (a.rect[0] ?? 0) - (b.rect[0] ?? 0))
    .map(({ url }) => url);
}

const pieceOf = (item: TextItem): Piece => {
  // pdf.js types the transform loosely; it is the text's matrix: [a, b, c, d, x, y].
  const [, , c = 0, d = 0, x = 0, y = 0] = item.transform as number[];
  return { text: item.str, x, y, width: item.width, size: Math.hypot(c, d) || item.height };
};

/** Pieces with text, grouped into rows by baseline, top to bottom. */
function rowsOf(pieces: readonly Piece[]): Row[] {
  const sorted = pieces
    .filter(({ text }) => text.trim() !== '')
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Row[] = [];
  for (const piece of sorted) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (row && first && Math.abs(first.y - piece.y) <= 0.4 * Math.min(first.size, piece.size)) {
      row.push(piece);
    } else {
      rows.push([piece]);
    }
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

/** "Page 2", "2 of 3", "2/3", or a number alone. */
const PAGE_NUMBER = /^(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i;

/**
 * A page's rows without its number, which says nothing about the person: its top row or its bottom
 * one, when that reads as a page number. A number anywhere else on the page stays.
 */
function withoutPageNumber(rows: readonly Row[]): Row[] {
  const last = rows.length - 1;
  return rows.filter(
    (row, index) => !((index === 0 || index === last) && PAGE_NUMBER.test(joined(row))),
  );
}

/** A vertical strip few rows cross, with text on both sides: the gap between two columns. */
function gutterOf(
  rows: readonly Row[],
  pageWidth: number,
): { start: number; end: number } | undefined {
  const BIN = 2;
  const bins = Math.ceil(pageWidth / BIN);
  const covered = new Array<number>(bins).fill(0);
  for (const row of rows) {
    const seen = new Set<number>();
    for (const { x, width } of row) {
      for (let bin = Math.floor(x / BIN); bin <= Math.floor((x + width) / BIN); bin++)
        seen.add(bin);
    }
    for (const bin of seen) covered[bin] = (covered[bin] ?? 0) + 1;
  }
  // The rows across the page above, between or below the columns: a name and contact line set
  // centred, a summary of a few lines, a footer. About 6 rows of 40.
  const quiet = Math.max(1, Math.floor(rows.length * 0.15));
  let best: { start: number; end: number; weight: number } | undefined;
  for (let bin = Math.floor((pageWidth * 0.15) / BIN); bin < (pageWidth * 0.85) / BIN; bin++) {
    if ((covered[bin] ?? 0) > quiet) continue;
    let end = bin;
    while (end + 1 < bins && (covered[end + 1] ?? 0) <= quiet) end++;
    const start = bin * BIN;
    const stop = (end + 1) * BIN;
    if (stop - start >= 10) {
      if (isColumns(rows, start, stop)) {
        const weight = stop - start;
        if (best === undefined || weight > best.weight) {
          best = { start, end: stop, weight };
        }
      }
    }
    bin = end;
  }
  return best && { start: best.start, end: best.end };
}

/**
 * Whether a quiet strip from `start` to `stop` divides two columns: each side has rows of its own,
 * with nothing beside them; or, where the columns line up row by row, the right side reads as a
 * column, not as dates or places set flush right: mostly longer pieces, starting on one edge, with
 * a fifth of the text. Text on both sides is a tenth of the page's at least.
 */
function isColumns(rows: readonly Row[], start: number, stop: number): boolean {
  let leftOnly = 0;
  let rightOnly = 0;
  let leftText = 0;
  let rightText = 0;
  let allText = 0;
  const rightPieces: Piece[] = [];
  for (const row of rows) {
    const left = row.filter((p) => p.x + p.width <= start);
    const right = row.filter((p) => p.x >= stop);
    if (left.length > 0 && right.length === 0) leftOnly++;
    if (right.length > 0 && left.length === 0) rightOnly++;
    rightPieces.push(...right);
    leftText += left.reduce((sum, { text }) => sum + text.length, 0);
    rightText += right.reduce((sum, { text }) => sum + text.length, 0);
    allText += row.reduce((sum, { text }) => sum + text.length, 0);
  }
  if (leftText < allText * 0.1 || rightText < allText * 0.1) return false;
  if (leftOnly >= 2 && rightOnly >= 2) return true;
  const lengths = rightPieces.map(({ text }) => text.length).sort((a, b) => a - b);
  const edge = Math.min(...rightPieces.map(({ x }) => x));
  const onEdge = rightPieces.filter(({ x }) => x - edge <= 3).length;
  return (
    (lengths[Math.floor(lengths.length / 2)] ?? 0) >= 20 &&
    onEdge >= rightPieces.length * 0.6 &&
    rightText >= allText * 0.2
  );
}

/**
 * A page's rows in reading order: as they are, or, across two columns, band by band: each band's
 * left column, then its right, then the row that ends it by running across the gutter (a header, a
 * line across the page or a footer keeps its place). A piece that only reaches into the gutter, as
 * a long address in a sidebar can, stays with the column it sits in.
 */
function readingOrder(rows: readonly Row[], pageWidth: number): Row[] {
  const gutter = gutterOf(rows, pageWidth);
  if (gutter === undefined) return [...rows];
  const across = ({ x, width }: Piece) => x < gutter.start && x + width > gutter.end;
  const middle = (gutter.start + gutter.end) / 2;
  const onLeft = ({ x, width }: Piece) => x + width / 2 < middle;
  const ordered: Row[] = [];
  let left: Row[] = [];
  let right: Row[] = [];
  for (const row of rows) {
    if (row.some(across)) {
      ordered.push(...left, ...right, row);
      left = [];
      right = [];
      continue;
    }
    const leftPart = row.filter(onLeft);
    const rightPart = row.filter((piece) => !onLeft(piece));
    if (leftPart.length > 0) left.push(leftPart);
    if (rightPart.length > 0) right.push(rightPart);
  }
  ordered.push(...left, ...right);
  return ordered;
}

/** Rows as lines, with headings (type clearly larger than the body's) and their links. */
function linesOf(rows: readonly { row: Row; links: string[] }[]): ResumeLine[] {
  const sizes = rows
    .flatMap(({ row }) =>
      row.flatMap(({ text, size }) => new Array<number>(text.length).fill(size)),
    )
    .sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] ?? 0;
  return rows.map(({ row, links }) => ({
    text: joined(row),
    heading: Math.max(...row.map(({ size }) => size)) >= body * 1.15,
    bold: false,
    ...(links.length > 0 ? { links } : {}),
  }));
}

/** A row's text: a space where pieces have a gap, a tab where the gap is wide. */
function joined(row: Row): string {
  let text = '';
  let end: number | undefined;
  for (const piece of row) {
    if (end !== undefined) {
      const gap = piece.x - end;
      if (gap > piece.size * 1.5) text += '\t';
      else if (gap > piece.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(piece.text)) text += ' ';
    }
    text += piece.text;
    end = piece.x + piece.width;
  }
  return text.replace(/[ ]{2,}/g, ' ').trim();
}
