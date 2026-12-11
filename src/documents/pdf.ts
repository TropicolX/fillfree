import fontkit from '@pdf-lib/fontkit';
import {
  beginText,
  endText,
  fill,
  PDFDocument,
  PDFHexString,
  PDFOperator,
  PDFOperatorNames,
  rectangle,
  setFillingRgbColor,
  setFontAndSize,
  setTextMatrix,
  setTextRise,
  type PDFFont,
  type PDFName,
  type PDFPage,
} from 'pdf-lib';
import type { PlacedText } from './flow';
import { piecesOf, type FontFile } from './fonts';
import { BLACK } from './colours';
import type { Colour } from './lines';
import type { Page } from './pages';

/*
 * A document's pages as a PDF: each run of text in its fonts, embedded as subsets, at the place and
 * the width the layout gave it, so it can be selected and copied, and reads back as it was
 * written. pdf-lib's `drawText` sets each glyph at its full advance, without the font's kerning,
 * so a line comes out wider than it was measured; text here is written with TJ instead, each glyph
 * moved to where fontkit's layout put it.
 */

/** A glyph to show: its code in the PDF's font, as hex, and its advance in the font's units. */
export interface Glyph {
  readonly code: string;
  readonly advance: number;
}

/** Where a layout puts a glyph, in the font's units, as fontkit gives it. */
export interface Position {
  readonly xAdvance: number;
  readonly xOffset: number;
  readonly yOffset: number;
}

/**
 * Glyphs shown at one height, `rise` points above the baseline: each glyph's code, and between
 * them the moves a TJ makes, in thousandths of the text's size, a positive one to the left.
 */
export interface Shown {
  readonly rise: number;
  readonly items: readonly (string | number)[];
}

/**
 * A run of glyphs as a PDF shows them, each where the layout put it: kerned, a mark moved over the
 * letter it sits on, and raised where it stacks on another. A PDF moves each glyph's full advance
 * on; the moves between make up the difference, and a last one ends the run where the layout
 * does, so what follows starts there.
 */
export function shownOf(
  glyphs: readonly Glyph[],
  positions: readonly Position[],
  unitsPerEm: number,
  size: number,
): Shown[] {
  const shown: { rise: number; items: (string | number)[] }[] = [];
  const move = (by: number) => {
    const last = shown.at(-1);
    if (by !== 0 && last !== undefined) last.items.push((-by * 1000) / unitsPerEm);
  };
  // Where the layout's pen is, and where the PDF's is, in the font's units.
  let pen = 0;
  let at = 0;
  glyphs.forEach((glyph, index) => {
    const { xAdvance = 0, xOffset = 0, yOffset = 0 } = positions[index] ?? {};
    const rise = (yOffset * size) / unitsPerEm;
    if (shown.at(-1)?.rise !== rise) shown.push({ rise, items: [] });
    move(pen + xOffset - at);
    shown.at(-1)?.items.push(glyph.code);
    at = pen + xOffset + glyph.advance;
    pen += xAdvance;
  });
  move(pen - at);
  return shown;
}

/** A TJ: glyphs' codes, and the moves between them. */
const showAdjusted = (document: PDFDocument, items: readonly (string | number)[]): PDFOperator =>
  PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [
    document.context.obj(
      items.map((item) => (typeof item === 'string' ? PDFHexString.of(item) : item)),
    ),
  ]);

/** What writing a page needs: its fonts embedded once for the document, named once on the page. */
interface Writer {
  readonly document: PDFDocument;
  readonly page: PDFPage;
  readonly fontOf: (file: FontFile) => Promise<PDFFont>;
  readonly names: Map<PDFFont, PDFName>;
}

const SIX_DIGITS = /^#[0-9a-f]{6}$/iu;

/**
 * A colour's red, green and blue, each from 0 to 1, from its six hex digits. Anything else is a
 * mistake in a template, refused rather than written into the PDF as a colour it can't show.
 */
export const rgbOf = (colour: Colour): [number, number, number] => {
  if (!SIX_DIGITS.test(colour))
    throw new Error(`A document’s colour isn’t six hex digits: ${colour}`);
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map(
    (at) => Number.parseInt(colour.slice(at, at + 2), 16) / 255,
  );
  return [red, green, blue];
};

/** A font's code for the mark it draws where it has no glyph, as pdf-lib writes it. */
const MISSING = '0000';

/** The operators that set `text` on a page `height` points high. */
async function textOf(writer: Writer, text: PlacedText, height: number): Promise<PDFOperator[]> {
  const { document, page, fontOf, names } = writer;
  const operators = [beginText(), setTextMatrix(1, 0, 0, 1, text.x, height - text.baseline)];
  let rise = 0;
  for (const { file, text: part } of piecesOf(text.run.face, text.text)) {
    const font = await fontOf(file);
    const name = names.get(font) ?? page.node.newFontDictionary(font.name, font.ref);
    names.set(font, name);
    // pdf-lib's codes for the glyphs fontkit lays the text out in, one four-digit hex each.
    const codes = font.encodeText(part).asString().match(/.{4}/g) ?? [];
    const { glyphs, positions } = file.font.layout(part);
    if (codes.length !== glyphs.length) throw new Error('A document’s text couldn’t be written.');
    // pdf-lib's widths leave out the mark for a missing glyph, code 0, which a PDF then moves on
    // by the default width, a whole em, whatever the mark's own advance.
    const shown = shownOf(
      glyphs.map(({ advanceWidth }, index) => {
        const code = codes[index] ?? '';
        return { code, advance: code === MISSING ? file.font.unitsPerEm : advanceWidth };
      }),
      positions,
      file.font.unitsPerEm,
      text.run.size,
    );
    operators.push(setFontAndSize(name, text.run.size));
    for (const { rise: next, items } of shown) {
      if (next !== rise) operators.push(setTextRise(next));
      rise = next;
      operators.push(showAdjusted(document, items));
    }
  }
  if (rise !== 0) operators.push(setTextRise(0));
  operators.push(endText());
  return operators;
}

/** The schemes a document's link may open: the web, an email and a phone. */
const OPENS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * A link's address as a PDF holds it, in ASCII, characters beyond it percent-encoded; none for an
 * address that isn't one, or that would open anything but a web page, an email or a phone.
 */
export function addressOf(link: string): string | undefined {
  if (!URL.canParse(link)) return undefined;
  const address = new URL(link);
  return OPENS.has(address.protocol) ? address.href : undefined;
}

/**
 * An address as a hex string. In a literal string, a lone bracket or a backslash would have to be
 * escaped, as in a page's address with "(" in it, and pdf-lib doesn't escape them.
 */
const hexOf = (address: string): PDFHexString =>
  PDFHexString.of(
    Array.from(address, (letter) => letter.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
  );

/** A link over `text` on a page `height` points high, from its baseline to its font's height. */
function linkOver(document: PDFDocument, page: PDFPage, text: PlacedText, height: number) {
  const address = text.run.link === undefined ? undefined : addressOf(text.run.link);
  const font = text.run.face.files[0]?.font;
  if (address === undefined || font === undefined) return;
  const scale = text.run.size / font.unitsPerEm;
  const baseline = height - text.baseline;
  const annotation = document.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [
      text.x,
      baseline + font.descent * scale,
      text.x + text.width,
      baseline + font.ascent * scale,
    ],
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: hexOf(address) },
  });
  page.node.addAnnot(document.context.register(annotation));
}

/** Options for the PDF as a whole. */
export interface PdfOptions {
  /** The document's title, which a PDF viewer shows; nothing else about it is written. */
  readonly title?: string;
}

/**
 * `pages` as a PDF's bytes. Its fonts are embedded as subsets of the files a document's text is
 * set from, each only if some text is, and a run with a link opens it from over its text. Its
 * information holds the title, if there's one, and nothing else: no dates, and no names of the
 * programs that made it.
 */
export async function pdfOf(pages: readonly Page[], options: PdfOptions = {}): Promise<Uint8Array> {
  const document = await PDFDocument.create({ updateMetadata: false });
  document.registerFontkit(fontkit);
  if (options.title !== undefined) document.setTitle(options.title);
  const embedded = new Map<FontFile, Promise<PDFFont>>();
  const fontOf = (file: FontFile): Promise<PDFFont> => {
    const font = embedded.get(file) ?? document.embedFont(file.bytes, { subset: true });
    embedded.set(file, font);
    return font;
  };
  for (const { paper, placed } of pages) {
    const page = document.addPage([paper.width, paper.height]);
    const writer: Writer = { document, page, fontOf, names: new Map() };
    // A page starts filling in black, and keeps a colour set until another is.
    let filling = BLACK;
    for (const item of placed) {
      const colour = (item.kind === 'text' ? item.run.colour : item.colour) ?? BLACK;
      if (colour !== filling) page.pushOperators(setFillingRgbColor(...rgbOf(colour)));
      filling = colour;
      if (item.kind === 'text') {
        page.pushOperators(...(await textOf(writer, item, paper.height)));
        linkOver(document, page, item, paper.height);
      } else {
        const bottom = paper.height - item.y - item.thickness;
        page.pushOperators(rectangle(item.x, bottom, item.width, item.thickness), fill());
      }
    }
  }
  return document.save();
}
