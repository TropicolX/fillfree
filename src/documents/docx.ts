import { BLACK } from './colours';
import { escaped, filesOf, FIRST_LINK, fontsOf, R, W, XML } from './docx-package';
import { depthOf, type Block, type Ends, type Frame, type Paragraph } from './flow';
import type { Face } from './fonts';
import { linesOf, type Colour, type Run } from './lines';
import type { Fill, Layout } from './pages';
import { addressOf, rgbOf } from './pdf';
import type { SetResume } from './plain';
import type { FacesByTypeface } from './templates';
import type { Typeface } from './typefaces';
import { zipOf } from './zip-writer';

/*
 * A set resume as a Word file, written from the same blocks its PDF is set from: each paragraph a
 * Word paragraph in its runs' faces, sizes and colours, on its leading, on the template's paper
 * inside its margins, for Word to break into lines and pages itself. Space between blocks is a
 * paragraph's space above, a rule a border under the paragraph before it, a line with two ends a
 * right tab at the column's edge, a marker a hanging indent, and a band of colour the paragraph's
 * shading. The name is in Word's Title style and each section's heading in Heading 1. Fonts are
 * named, not embedded. Word measures most things in twentieths of a point.
 */

/** A face as Word names it: its typeface, and whether it's the bold. */
interface Named {
  readonly typeface: Typeface;
  readonly bold: boolean;
}

/** A band of colour behind a paragraph, reaching past its text by these points. */
interface Band {
  readonly colour: Colour;
  readonly above: number;
  readonly below: number;
  readonly left: number;
  readonly right: number;
}

/** A block of text as a Word paragraph: the points above it, and what's drawn around it. */
interface Item {
  readonly block: Paragraph | Ends;
  /** The width of the column it's set in, for a right tab at its edge. */
  readonly width: number;
  before: number;
  band?: Band;
  rule?: { readonly thickness: number; readonly colour: Colour; readonly space: number };
}

const twips = (points: number) => Math.round(points * 20);

/** A border's distance from the text, in whole points, as Word holds it: 31 at most. */
const spaceOf = (points: number) => Math.min(31, Math.max(0, Math.round(points)));

/** A colour's six hex digits, as Word writes them; anything else is refused, as in a PDF. */
const hexOf = (colour: Colour): string =>
  rgbOf(colour)
    .map((part) =>
      Math.round(part * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();

const visible = (runs: readonly Run[] | undefined): boolean =>
  (runs ?? []).some(({ text }) => text.trim() !== '');

/**
 * A paragraph as Word can set it. A marker its width can't hold on one line, as a long skill
 * category in Timeline's column, is broken in that width in the PDF, beside its text; a Word
 * paragraph can't set two things side by side, so the marker goes on its own line above the text,
 * kept with it.
 */
function inWord(block: Paragraph): Paragraph[] {
  const room = block.markerWidth ?? 0;
  if (!visible(block.marker) || !(room > 0) || linesOf(block.marker ?? [], room).length < 2) {
    return [block];
  }
  const marker: Paragraph = {
    kind: 'paragraph',
    runs: block.marker ?? [],
    leading: block.leading,
    keepWithNext: true,
    inset: block.markerAt ?? 0,
  };
  return [marker, { ...block, marker: [] }];
}

/**
 * A flow's blocks as Word paragraphs, each with the space above it. Space at the flow's top is
 * dropped, as at a frame's, and a paragraph with no words is left out, as a PDF sets none.
 */
function itemsOf(blocks: readonly Block[], width: number, band: Band | undefined): Item[] {
  const items: Item[] = [];
  let space = 0;
  for (const block of blocks) {
    if (block.kind === 'space') {
      space += block.height;
    } else if (block.kind === 'rule') {
      // A rule is drawn under the paragraph before it; every template's rule has one.
      const last = items.at(-1);
      const colour = block.colour ?? BLACK;
      if (last !== undefined) last.rule = { thickness: block.thickness, colour, space };
      space = 0;
    } else if (block.kind === 'ends' || visible(block.runs)) {
      for (const each of block.kind === 'ends' ? [block] : inWord(block)) {
        items.push({
          block: each,
          width,
          before: items.length === 0 ? 0 : space,
          ...(band === undefined ? {} : { band }),
        });
        space = 0;
      }
    }
  }
  return items;
}

const contains = (fill: Fill, frame: Frame) =>
  fill.x <= frame.x &&
  fill.y <= frame.y &&
  frame.x + frame.width <= fill.x + fill.width &&
  frame.y + frame.height <= fill.y + fill.height;

/**
 * Every flow's paragraphs, in the order their frames go down the first page, as Banner's header
 * comes before its sections. A flow drawn on a fill of colour, as Banner's header is, has it as its
 * band; the space from one flow to the next is the space between them on the first page. Every
 * template sets its flows across the same column, so they share the page's margins.
 */
function itemsOfAll({ layout, flows }: SetResume): Item[] {
  const framed = Object.entries(flows)
    .flatMap(([name, blocks]) => {
      const frame = layout.first[name];
      return frame === undefined ? [] : [{ frame, blocks }];
    })
    .sort((one, other) => one.frame.y - other.frame.y);
  const items: Item[] = [];
  /** Where the last flow's text, or the band behind it, ends on the first page. */
  let foot: number | undefined;
  for (const { frame, blocks } of framed) {
    const fill = layout.behind?.find((each) => contains(each, frame));
    const band: Band | undefined =
      fill === undefined
        ? undefined
        : {
            colour: fill.colour,
            above: frame.y - fill.y,
            below: fill.y + fill.height - frame.y - frame.height,
            left: frame.x - fill.x,
            right: fill.x + fill.width - frame.x - frame.width,
          };
    const own = itemsOf(blocks, frame.width, band);
    const first = own[0];
    if (first === undefined) continue;
    if (foot !== undefined) first.before = Math.max(0, frame.y - foot);
    foot = frame.y + depthOf(blocks, frame.width) + spaceOf(band?.below ?? 0);
    items.push(...own);
  }
  return items;
}

/** A run of text: its face named, its size in half points, its colour. */
function runOf(run: Run, names: ReadonlyMap<Face, Named>, linkOf: (address: string) => string) {
  const named = names.get(run.face);
  if (named === undefined) throw new Error('A document’s face isn’t one of its typefaces.');
  const size = Math.round(run.size * 2);
  const properties = [
    `<w:rPr>${fontsOf(named.typeface)}${named.bold ? '<w:b/><w:bCs/>' : ''}`,
    `<w:color w:val="${hexOf(run.colour ?? BLACK)}"/>`,
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`,
  ].join('');
  const text = run.text
    .split(/(\n|\t)/u)
    .map((part) => {
      if (part === '\n') return '<w:br/>';
      if (part === '\t') return '<w:tab/>';
      return part === '' ? '' : `<w:t xml:space="preserve">${escaped(part)}</w:t>`;
    })
    .join('');
  const written = `<w:r>${properties}${text}</w:r>`;
  const address = run.link === undefined ? undefined : addressOf(run.link);
  return address === undefined
    ? written
    : `<w:hyperlink r:id="${linkOf(address)}">${written}</w:hyperlink>`;
}

const TAB = '<w:r><w:tab/></w:r>';

/**
 * A border on a paragraph's `side`, `points` from its text and `thickness` points thick: in eighths
 * of a point, from Word's thinnest, a quarter, to its thickest, 12.
 */
const border = (side: string, colour: Colour, points: number, thickness = 0.25) => {
  const eighths = Math.min(96, Math.max(2, Math.round(thickness * 8)));
  const space = spaceOf(points);
  const colours = `w:color="${hexOf(colour)}"`;
  return `<w:${side} w:val="single" w:sz="${eighths}" w:space="${space}" ${colours}/>`;
};

/** A paragraph's properties, in the order Word's schema gives them. */
function propertiesOf(item: Item): string {
  const { block, before, rule } = item;
  const paragraph = block.kind === 'paragraph' ? block : undefined;
  // A paragraph's own shade, as Shaded's heading has, reaches the column's left edge.
  const band: Band | undefined =
    paragraph?.shade === undefined
      ? item.band
      : {
          colour: paragraph.shade.colour,
          above: paragraph.shade.pad,
          below: paragraph.shade.pad,
          left: paragraph.inset ?? 0,
          right: 0,
        };
  const bottom =
    rule === undefined
      ? band === undefined
        ? ''
        : border('bottom', band.colour, band.below)
      : border('bottom', rule.colour, rule.space, rule.thickness);
  // A band's borders, in its own colour, take its shading out past the text.
  const borders =
    band === undefined
      ? bottom
      : [
          border('top', band.colour, band.above),
          border('left', band.colour, band.left),
          bottom,
          border('right', band.colour, band.right),
        ].join('');
  const inset = paragraph?.inset ?? 0;
  const marked = visible(paragraph?.marker);
  // A line's end at the column's right edge, or a list item's text where its marker's tab goes.
  const stop =
    block.kind === 'ends'
      ? { kind: 'right', at: item.width }
      : marked
        ? { kind: 'left', at: inset }
        : undefined;
  const hanging = marked ? ` w:hanging="${twips(inset - (paragraph?.markerAt ?? 0))}"` : '';
  return [
    paragraph?.role === undefined
      ? ''
      : `<w:pStyle w:val="${paragraph.role === 'name' ? 'Title' : 'Heading1'}"/>`,
    block.keepWithNext === true ? '<w:keepNext/>' : '',
    borders === '' ? '' : `<w:pBdr>${borders}</w:pBdr>`,
    band === undefined
      ? ''
      : `<w:shd w:val="clear" w:color="auto" w:fill="${hexOf(band.colour)}"/>`,
    stop === undefined
      ? ''
      : `<w:tabs><w:tab w:val="${stop.kind}" w:pos="${twips(stop.at)}"/></w:tabs>`,
    `<w:spacing w:before="${twips(before)}" w:after="0" w:line="${twips(block.leading)}"`,
    ' w:lineRule="exact"/>',
    inset === 0 ? '' : `<w:ind w:left="${twips(inset)}"${hanging}/>`,
    paragraph?.align === 'centre' ? '<w:jc w:val="center"/>' : '',
  ].join('');
}

/** A paragraph's runs: a marker and a tab before its text, or a line's start, a tab and its end. */
function contentOf(block: Paragraph | Ends, write: (runs: readonly Run[]) => string): string {
  if (block.kind === 'ends') {
    return write(block.start) + (visible(block.end) ? TAB + write(block.end) : '');
  }
  return (visible(block.marker) ? write(block.marker ?? []) + TAB : '') + write(block.runs);
}

/**
 * The typefaces the resume's text is in, and the typeface and size most of it is in, for text the
 * person adds.
 */
function usualOf(items: readonly Item[], names: ReadonlyMap<Face, Named>) {
  const typefaces = new Map<Typeface, number>();
  const sizes = new Map<number, number>();
  for (const { block } of items) {
    const runs =
      block.kind === 'ends'
        ? [...block.start, ...block.end]
        : [...(block.marker ?? []), ...block.runs];
    for (const { face, size, text } of runs) {
      const typeface = names.get(face)?.typeface;
      if (typeface !== undefined)
        typefaces.set(typeface, (typefaces.get(typeface) ?? 0) + text.length);
      sizes.set(size, (sizes.get(size) ?? 0) + text.length);
    }
  }
  const most = <T>(counts: Map<T, number>, otherwise: T): T =>
    [...counts].reduce<[T, number]>(
      (best, each) => (each[1] > best[1] ? each : best),
      [otherwise, -1],
    )[0];
  return {
    used: [...typefaces.keys()],
    typeface: most<Typeface>(typefaces, 'inter'),
    size: most(sizes, 10),
  };
}

/** The page's size and margins: the main column's frame on every page after the first. */
function sectionOf({ paper, first, rest }: Layout): string {
  const column = rest['main'] ??
    first['main'] ?? { x: 0, y: 0, width: paper.width, height: paper.height };
  return (
    `<w:sectPr><w:pgSz w:w="${twips(paper.width)}" w:h="${twips(paper.height)}"/>` +
    `<w:pgMar w:top="${twips(column.y)}"` +
    ` w:right="${twips(paper.width - column.x - column.width)}"` +
    ` w:bottom="${twips(paper.height - column.y - column.height)}" w:left="${twips(column.x)}"` +
    ' w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
  );
}

/** Options for the Word file as a whole. */
export interface DocxOptions {
  /** The document's title, which Word shows in its properties; nothing else about it is written. */
  readonly title?: string;
}

/**
 * `set` as a Word file's bytes, in `faces`, the typefaces its runs are set in. A run with a link
 * opens it, as in the PDF. The file's properties hold the title, if there's one, and nothing else:
 * no dates, no author, and no names of the programs that made it.
 */
export async function docxOf(
  set: SetResume,
  faces: FacesByTypeface,
  options: DocxOptions = {},
): Promise<Uint8Array> {
  const names = new Map<Face, Named>(
    Object.values(faces).flatMap(({ typeface, regular, bold }): [Face, Named][] => [
      [regular, { typeface, bold: false }],
      [bold, { typeface, bold: true }],
    ]),
  );
  const links = new Map<string, string>();
  const linkOf = (address: string) => {
    const id = links.get(address) ?? `rId${links.size + FIRST_LINK}`;
    links.set(address, id);
    return id;
  };
  const write = (runs: readonly Run[]) => runs.map((run) => runOf(run, names, linkOf)).join('');
  const items = itemsOfAll(set);
  const paragraphs = items.map(
    (item) => `<w:p><w:pPr>${propertiesOf(item)}</w:pPr>${contentOf(item.block, write)}</w:p>`,
  );
  const document = [
    XML,
    `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>`,
    // Word wants a paragraph, even in a document with nothing in it.
    paragraphs.length === 0 ? '<w:p/>' : paragraphs.join(''),
    sectionOf(set.layout),
    '</w:body></w:document>',
  ].join('');
  return zipOf(filesOf({ document, links, ...options, ...usualOf(items, names) }));
}
