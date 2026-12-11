import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import * as colours from './colours';
import type { Placed } from './flow';
import type { FontFile } from './fonts';
import { INTER_FOR_TESTS } from './inter.fixture';
import type { Run } from './lines';
import { LETTER, type Page } from './pages';
import { addressOf, pdfOf, rgbOf, shownOf } from './pdf';

const { regular, bold } = INTER_FOR_TESTS;
const [latin, latinExt] = regular.files;
const [latinBold] = bold.files;

/** `text` as `shownOf` shows it from `file` at `size`, each glyph named by its characters. */
const shown = (file: FontFile | undefined, text: string, size = 10) => {
  if (file === undefined) throw new Error('No font file');
  const { glyphs, positions } = file.font.layout(text);
  return shownOf(
    glyphs.map((glyph) => ({
      code: String.fromCodePoint(...glyph.codePoints),
      advance: glyph.advanceWidth,
    })),
    positions,
    file.font.unitsPerEm,
    size,
  );
};

const text = (value: string, x: number, baseline: number, run: Partial<Run> = {}): Placed => ({
  kind: 'text',
  run: { text: value, face: regular, size: 11, ...run },
  text: value,
  x,
  baseline,
  width: 0,
});

const page = (placed: readonly Placed[], paper = LETTER): Page => ({ paper, placed });

const opened = (bytes: Uint8Array) => PDFDocument.load(bytes, { updateMetadata: false });

/** The address a link's action opens, as text, written as either kind of PDF string. */
const addressIn = (action: PDFDict | undefined) => {
  const address = action?.lookup(PDFName.of('URI'));
  return address instanceof PDFHexString || address instanceof PDFString
    ? address.decodeText()
    : undefined;
};

/** The fonts a PDF's first page names. */
const fontsOf = async (bytes: Uint8Array) => {
  const document = await opened(bytes);
  const resources = document.getPage(0).node.Resources();
  const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict);
  return (fonts?.values() ?? []).map((ref) => {
    const font = document.context.lookup(ref, PDFDict);
    const [descendant] = font.lookup(PDFName.of('DescendantFonts'), PDFArray).asArray();
    const descriptor = document.context
      .lookup(descendant, PDFDict)
      .lookup(PDFName.of('FontDescriptor'), PDFDict);
    const file = descriptor.lookup(PDFName.of('FontFile2'));
    return {
      subtype: font.lookup(PDFName.of('Subtype'))?.toString(),
      unicode: font.has(PDFName.of('ToUnicode')),
      file: file instanceof PDFRawStream ? file.getContentsSize() : 0,
    };
  });
};

/** A PDF's first page's drawing, as text. */
const drawingOf = async (bytes: Uint8Array) => {
  const document = await opened(bytes);
  const contents = document.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
  return streams
    .map((stream) => {
      const raw = stream instanceof PDFRef ? document.context.lookup(stream) : stream;
      if (!(raw instanceof PDFRawStream)) return '';
      return new TextDecoder().decode(decodePDFRawStream(raw).decode());
    })
    .join('\n');
};

describe('a document’s text as a PDF shows it', () => {
  it('moves each kerned pair together by the kerning', () => {
    // Inter as Fontsource 5.3.0 ships it: "A" is 1413 units on, 1273 before a "V", in 2048.
    expect(shown(latin, 'AV')).toEqual([{ rise: 0, items: ['A', (140 * 1000) / 2048, 'V'] }]);
  });

  it('ends a run where its layout does, so what follows starts there', () => {
    for (const value of ['AVATAR WAY', 'Harbour Ferries', 'Tow yard, Ystad']) {
      const { positions } = latin?.font.layout(value) ?? { positions: [] };
      const laidOut = positions.reduce((sum, { xAdvance }) => sum + xAdvance, 0);
      const [{ items } = { items: [] }] = shown(latin, value);
      const moved = items.reduce<number>(
        (sum, item) =>
          typeof item === 'number'
            ? sum - (item * 2048) / 1000
            : sum + (latin?.font.glyphForCodePoint(item.codePointAt(0) ?? 0).advanceWidth ?? 0),
        0,
      );
      expect(moved).toBeCloseTo(laidOut, 6);
    }
  });

  it('moves a mark back over the letter it sits on, and on again after it', () => {
    const tilde = String.fromCodePoint(0x0303);
    // The tilde is drawn 1148 units back from where the "q" ends, and takes no room of its own.
    expect(shown(latin, `q${tilde}`)).toEqual([
      { rise: 0, items: ['q', (1148 * 1000) / 2048, tilde, (-1148 * 1000) / 2048] },
    ]);
  });

  it('raises a mark that stacks on another', () => {
    const acute = String.fromCodePoint(0x0301);
    // An acute over "à" sits 839 units back and 440 up, at 10 points 2.1484375 above the line.
    expect(shown(latin, `à${acute}`)).toEqual([
      { rise: 0, items: ['à'] },
      { rise: (440 * 10) / 2048, items: [(839 * 1000) / 2048, acute, (-839 * 1000) / 2048] },
    ]);
  });
});

const LINK = 'https://linkedin.com/in/linnea-haverkamp';

describe('a link’s address', () => {
  it('opens a web page, an email or a phone, and nothing else', () => {
    for (const address of [LINK, 'mailto:linnea.haverkamp@example.com', 'tel:+46701234567']) {
      expect(addressOf(address)).toBe(address);
    }
    for (const address of ['javascript:alert(1)', 'file:///etc/hosts', 'data:text/html,hi', '']) {
      expect(addressOf(address)).toBeUndefined();
    }
    // Not an address without its scheme: a template adds one.
    expect(addressOf('linkedin.com/in/linnea-haverkamp')).toBeUndefined();
  });

  it('is written in ASCII, the rest percent-encoded', () => {
    expect(addressOf('https://example.com/sjöfart')).toBe('https://example.com/sj%C3%B6fart');
    expect(addressOf('https://bär.example/')).toBe('https://xn--br-via.example/');
  });
});

describe('a document as a PDF', () => {
  it('has a page for each of the document’s, each the size of its paper', async () => {
    const document = await opened(
      await pdfOf([page([]), page([], { width: 595.28, height: 841.89 })]),
    );
    expect(document.getPages().map((each) => each.getSize())).toEqual([
      { width: 612, height: 792 },
      { width: 595.28, height: 841.89 },
    ]);
  });

  it('embeds a readable subset of each file its text is set from, and no other', async () => {
    const bytes = await pdfOf([
      page([
        text('Linnea Haverkamp', 56, 60, { face: bold, size: 20 }),
        text('Łódź', 56, 90),
        text('Ystad', 56, 110),
      ]),
    ]);
    const fonts = await fontsOf(bytes);
    // Bold's Latin file, and regular's Latin and Latin Extended ones ("Ł" is only in the second).
    expect(fonts).toHaveLength(3);
    for (const font of fonts) {
      expect(font).toMatchObject({ subtype: '/Type0', unicode: true });
      expect(font.file).toBeGreaterThan(0);
    }
    // A handful of glyphs, not the files whole.
    const smallest = Math.min(
      ...[latin, latinExt, latinBold].map((file) => file?.bytes.length ?? 0),
    );
    expect(Math.max(...fonts.map(({ file }) => file))).toBeLessThan(smallest);
  });

  it('writes text with each glyph’s move, not at the glyphs’ full advances', async () => {
    const drawing = await drawingOf(await pdfOf([page([text('AVATAR WAY', 56, 60)])]));
    expect(drawing).toContain('TJ');
    expect(drawing).toContain('68.359375');
    expect(drawing).not.toMatch(/\bTj\b/);
    // At 56 across and 60 down a Letter page, 732 up from its foot.
    expect(drawing).toContain('1 0 0 1 56 732 Tm');
  });

  it('fills each run and rule in its colour, setting a colour only where it changes', async () => {
    expect(rgbOf('#1f3b57')).toEqual([31 / 255, 59 / 255, 87 / 255]);
    // Only six digits: a short or broken one would put NaN in the PDF, as the preview still drew it.
    for (const wrong of ['#fff', '#1f3b5', '#1f3b5g', '1f3b57'] as const) {
      expect(() => rgbOf(wrong as `#${string}`)).toThrow('six hex digits');
    }
    // So every colour a document prints in is one.
    for (const colour of Object.values(colours)) expect(() => rgbOf(colour)).not.toThrow();
    const band: Placed = {
      kind: 'rule',
      x: 0,
      y: 0,
      width: 612,
      thickness: 120,
      colour: '#1f3b57',
    };
    const rule: Placed = { kind: 'rule', x: 56, y: 230, width: 483, thickness: 1 };
    const drawing = await drawingOf(
      await pdfOf([
        page([
          band,
          text('Linnea', 56, 60, { colour: '#ffffff' }),
          text('Haverkamp', 120, 60, { colour: '#ffffff' }),
          text('Experience', 56, 200, { colour: '#1f3b57' }),
          text('Deck officer', 56, 220),
          rule,
        ]),
      ]),
    );
    const fills = [...drawing.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/gu)].map((match) =>
      [1, 2, 3].map((at) => Math.round(Number(match[at]) * 255)),
    );
    // Navy for the band, white for both runs of the name, navy, then black from there on.
    expect(fills).toEqual([
      [31, 59, 87],
      [255, 255, 255],
      [31, 59, 87],
      [0, 0, 0],
    ]);
    // Each before what it fills: the band's rectangle after the first.
    expect(drawing.indexOf(' rg')).toBeLessThan(drawing.indexOf('0 672 612 120 re'));
  });

  it('draws a rule where the layout put it', async () => {
    const rule: Placed = { kind: 'rule', x: 56, y: 100, width: 483, thickness: 1 };
    const drawing = await drawingOf(await pdfOf([page([rule])]));
    // 100 down to its top, so 691 up to its foot.
    expect(drawing).toContain('56 691 483 1 re');
  });

  it('opens a run’s link from over its text, from its baseline to its font’s height', async () => {
    // "LinkedIn" at 10 points, 40 wide.
    const linked = (link: string): Placed => ({
      ...text('LinkedIn', 56, 60, { link, size: 10 }),
      width: 40,
    });
    const [made] = (await opened(await pdfOf([page([linked(LINK)])]))).getPages();
    const annotations = made?.node.Annots()?.asArray() ?? [];
    expect(annotations).toHaveLength(1);
    const annotation = made?.doc.context.lookup(annotations[0], PDFDict);
    const rect = annotation
      ?.lookup(PDFName.of('Rect'), PDFArray)
      .asArray()
      .map((value) => (value instanceof PDFNumber ? value.asNumber() : Number.NaN));
    // 732 up from the page's foot; Inter reaches 1984 up and 494 down in 2048, at 10 points.
    expect(rect?.map((value) => Math.round(value * 1000) / 1000)).toEqual([
      56,
      Math.round((732 - (494 * 10) / 2048) * 1000) / 1000,
      96,
      Math.round((732 + (1984 * 10) / 2048) * 1000) / 1000,
    ]);
    const action = annotation?.lookup(PDFName.of('A'), PDFDict);
    expect(action?.lookup(PDFName.of('S'))?.toString()).toBe('/URI');
    expect(addressIn(action)).toBe(LINK);
    // Addresses with a lone bracket or a backslash, which a literal string would have to escape.
    for (const odd of [
      'https://en.wikipedia.org/wiki/Pilot_(boat',
      String.raw`mailto:harbour\pilot(on-call@example.com`,
    ]) {
      const [oddly] = (await opened(await pdfOf([page([linked(odd)])]))).getPages();
      const [ref] = oddly?.node.Annots()?.asArray() ?? [];
      const oddAction = oddly?.doc.context.lookup(ref, PDFDict).lookup(PDFName.of('A'), PDFDict);
      expect(addressIn(oddAction)).toBe(odd);
    }
    // A link that would run a script, or isn't an address, isn't written.
    for (const link of ['javascript:alert(1)', 'linkedin.com/in/linnea-haverkamp']) {
      const [none] = (await opened(await pdfOf([page([linked(link)])]))).getPages();
      expect(none?.node.Annots()?.size() ?? 0).toBe(0);
    }
  });

  it('writes nothing about the document but its title', async () => {
    const titled = await opened(await pdfOf([page([])], { title: 'Linnea Haverkamp, resume' }));
    expect(titled.getTitle()).toBe('Linnea Haverkamp, resume');
    for (const document of [titled, await opened(await pdfOf([page([])]))]) {
      expect(document.getProducer()).toBeUndefined();
      expect(document.getCreator()).toBeUndefined();
      expect(document.getCreationDate()).toBeUndefined();
      expect(document.getModificationDate()).toBeUndefined();
      expect(document.getAuthor()).toBeUndefined();
    }
  });
});
