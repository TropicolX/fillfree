import { describe, expect, it } from 'vitest';
import { readZipEntry } from '../resume/zip';
import { banner } from './banner';
import { GREY, NAVY, WINE } from './colours';
import { docxOf } from './docx';
import type { Block, Paragraph } from './flow';
import { INTER_FOR_TESTS } from './inter.fixture';
import type { Run } from './lines';
import { A4, type Layout } from './pages';
import { LINNEA } from './resume.fixture';
import { SOURCE_SERIF_FOR_TESTS } from './source-serif.fixture';
import type { FacesByTypeface } from './templates';

const FACES: FacesByTypeface = { inter: INTER_FOR_TESTS, 'source-serif': SOURCE_SERIF_FOR_TESTS };
const { regular, bold } = INTER_FOR_TESTS;

/** A4 inside margins of 54 points at the sides and 50 at the top and foot. */
const COLUMN = { x: 54, y: 50, width: A4.width - 108, height: A4.height - 100 };
const LAYOUT: Layout = { paper: A4, first: { main: COLUMN }, rest: { main: COLUMN } };

const run = (text: string, more: Partial<Run> = {}): Run => ({
  text,
  face: regular,
  size: 10,
  ...more,
});

const paragraph = (runs: readonly Run[], more: Partial<Paragraph> = {}): Paragraph => ({
  kind: 'paragraph',
  runs,
  leading: 14,
  ...more,
});

/** A Word file's part, as text. */
const partOf = async (docx: Uint8Array, name: string): Promise<string> => {
  const bytes = await readZipEntry(docx, name);
  if (bytes === undefined) throw new Error(`No ${name}`);
  return new TextDecoder().decode(bytes);
};

/** `blocks` in one column as a Word file. */
const docx = (blocks: readonly Block[]) =>
  docxOf({ layout: LAYOUT, flows: { main: blocks } }, FACES);

/** The paragraphs of `blocks` as a Word file writes them, each whole. */
const paragraphsOf = async (blocks: readonly Block[]): Promise<string[]> =>
  (await partOf(await docx(blocks), 'word/document.xml')).match(/<w:p>.*?<\/w:p>/gu) ?? [];

/** A run as Word holds it, in Inter unless said. */
const written = (text: string, more: string, family = 'Inter') =>
  `<w:r><w:rPr><w:rFonts w:ascii="${family}" w:hAnsi="${family}" w:eastAsia="${family}"` +
  ` w:cs="${family}"/>${more}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;

const TAB = '<w:r><w:tab/></w:r>';

describe('a set resume as a Word file', () => {
  it('writes each run in its typeface, weight, size and colour', async () => {
    const [line] = await paragraphsOf([
      paragraph([
        run('Second Officer', { face: bold, size: 10.5 }),
        run(', Northwind Freight', { size: 10.5, colour: NAVY }),
        run(' since 2021', { face: SOURCE_SERIF_FOR_TESTS.regular, size: 9.5 }),
      ]),
    ]);

    expect(line).toContain(
      written(
        'Second Officer',
        '<w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="21"/><w:szCs w:val="21"/>',
      ) +
        written(
          ', Northwind Freight',
          '<w:color w:val="1F3B57"/><w:sz w:val="21"/><w:szCs w:val="21"/>',
        ) +
        written(
          ' since 2021',
          '<w:color w:val="000000"/><w:sz w:val="19"/><w:szCs w:val="19"/>',
          'Source Serif 4',
        ),
    );
  });

  it('puts the name in Word’s Title style and each section’s heading in Heading 1', async () => {
    const file = await docx([
      paragraph([run('Linnea Haverkamp')], { role: 'name' }),
      paragraph([run('Experience')], { role: 'heading' }),
      paragraph([run('Kept the bridge watch.')]),
    ]);
    const paragraphs = (await partOf(file, 'word/document.xml')).match(/<w:p>.*?<\/w:p>/gu) ?? [];

    expect(paragraphs.map((each) => /<w:pStyle w:val="(\w+)"\/>/u.exec(each)?.[1])).toEqual([
      'Title',
      'Heading1',
      undefined,
    ]);
    const styles = await partOf(file, 'word/styles.xml');
    expect(styles).toContain(
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/>',
    );
    // Word knows its own heading by the name in lower case, and puts it in the navigation pane by
    // its outline level.
    expect(styles).toContain(
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>',
    );
    expect(styles).toContain('<w:outlineLvl w:val="0"/>');
  });

  it('sets each paragraph on its leading, with the space above it, none at the top', async () => {
    const paragraphs = await paragraphsOf([
      { kind: 'space', height: 10 },
      paragraph([run('Linnea Haverkamp')], { leading: 30, keepWithNext: true }),
      { kind: 'space', height: 4 },
      { kind: 'space', height: 2 },
      paragraph([run('Harbour pilot')]),
    ]);

    expect(paragraphs[0]).toContain(
      '<w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="600" w:lineRule="exact"/>',
    );
    expect(paragraphs[1]).toContain(
      '<w:pPr><w:spacing w:before="120" w:after="0" w:line="280" w:lineRule="exact"/></w:pPr>',
    );
  });

  it('draws a rule as a border under the paragraph before it, as far below it', async () => {
    const paragraphs = await paragraphsOf([
      paragraph([run('Experience')], { keepWithNext: true }),
      { kind: 'space', height: 2 },
      { kind: 'rule', thickness: 0.6, colour: WINE, keepWithNext: true },
      { kind: 'space', height: 7 },
      paragraph([run('Kept the bridge watch.')]),
    ]);

    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain(
      '<w:pBdr><w:bottom w:val="single" w:sz="5" w:space="2" w:color="7A1F2E"/></w:pBdr>',
    );
    expect(paragraphs[1]).toContain('<w:spacing w:before="140"');
  });

  it('sets a line’s end on a right tab at the column’s edge, after its start', async () => {
    const [both, startOnly] = await paragraphsOf([
      { kind: 'ends', start: [run('Deck officer')], end: [run('2019 – 2023')], leading: 15 },
      { kind: 'ends', start: [run('Radio operator’s certificate')], end: [], leading: 15 },
    ]);
    const edge = Math.round(COLUMN.width * 20);

    expect(both).toContain(`<w:tabs><w:tab w:val="right" w:pos="${edge}"/></w:tabs>`);
    expect(both).toContain(`Deck officer</w:t></w:r>${TAB}<w:r>`);
    expect(both?.endsWith('2019 – 2023</w:t></w:r></w:p>')).toBe(true);
    expect(startOnly).not.toContain(TAB);
  });

  it('hangs a marker before its text, the text on a tab at its inset', async () => {
    const [bullet, dated, undated] = await paragraphsOf([
      paragraph([run('Trained 12 new deck cadets.')], { inset: 12, marker: [run('•')] }),
      paragraph([run('Deck officer')], {
        inset: 112,
        // As Timeline sets them, at a size its column holds.
        marker: [run('May 2019 – May 2024', { size: 9.5 })],
        markerWidth: 100,
      }),
      paragraph([run('Deck officer')], { inset: 112, marker: [], markerWidth: 100 }),
    ]);

    expect(bullet).toContain('<w:tabs><w:tab w:val="left" w:pos="240"/></w:tabs>');
    expect(bullet).toContain('<w:ind w:left="240" w:hanging="240"/>');
    expect(bullet).toContain(`•</w:t></w:r>${TAB}<w:r>`);
    expect(dated).toContain('<w:ind w:left="2240" w:hanging="2240"/>');
    expect(dated).toContain(`May 2019 – May 2024</w:t></w:r>${TAB}<w:r>`);
    // With no dates, the text is only set in.
    expect(undated).toContain('<w:ind w:left="2240"/>');
    expect(undated).not.toContain('<w:tabs>');
    expect(undated).not.toContain(TAB);
  });

  it('sets a marker its column can’t hold on its own line, kept with its text', async () => {
    const [marker, text] = await paragraphsOf([
      paragraph([run('Pilotage, Radar navigation')], {
        inset: 112,
        marker: [run('Navigation and bridge resource management', { face: bold })],
        markerWidth: 100,
      }),
    ]);

    // The PDF breaks it in the column; Word can't set two things side by side in a paragraph.
    expect(marker).toContain('<w:keepNext/>');
    expect(marker).not.toContain('<w:ind');
    expect(marker).not.toContain(TAB);
    expect(marker).toContain('Navigation and bridge resource management</w:t></w:r></w:p>');
    expect(text).toContain('<w:spacing w:before="0"');
    expect(text).toContain('<w:ind w:left="2240"/>');
    expect(text).not.toContain(TAB);
    expect(text).toContain('Pilotage, Radar navigation</w:t></w:r></w:p>');
  });

  it('shades a paragraph’s band to the column’s left edge, its pad above and below', async () => {
    const [heading] = await paragraphsOf([
      paragraph([run('Experience')], { inset: 6, shade: { colour: GREY, pad: 3 } }),
    ]);
    const side = (name: string, space: number) =>
      `<w:${name} w:val="single" w:sz="2" w:space="${space}" w:color="EBEBEB"/>`;

    expect(heading).toContain(
      `<w:pBdr>${side('top', 3)}${side('left', 6)}${side('bottom', 3)}${side('right', 0)}` +
        '</w:pBdr>' +
        '<w:shd w:val="clear" w:color="auto" w:fill="EBEBEB"/>',
    );
    expect(heading).toContain('<w:ind w:left="120"/>');
  });

  it('centres a centred line', async () => {
    const [centred, left] = await paragraphsOf([
      paragraph([run('Linnea Haverkamp')], { align: 'centre' }),
      paragraph([run('Harbour pilot')]),
    ]);

    expect(centred).toContain('<w:jc w:val="center"/>');
    expect(left).not.toContain('<w:jc');
  });

  it('opens a link from its text, each address once, leaving anything else as text', async () => {
    const file = await docx([
      paragraph([
        run('linnea.haverkamp@example.com', { link: 'mailto:linnea.haverkamp@example.com' }),
        run(' · '),
        run('example.com/linnea', { link: 'https://example.com/linnea?a=1&b=2' }),
      ]),
      paragraph([
        run('Portfolio', { link: 'https://example.com/linnea?a=1&b=2' }),
        run('Run this', { link: 'javascript:alert(1)' }),
      ]),
    ]);
    const document = await partOf(file, 'word/document.xml');

    expect(document.match(/<w:hyperlink r:id="(\w+)">/gu)).toEqual([
      '<w:hyperlink r:id="rId4">',
      '<w:hyperlink r:id="rId5">',
      '<w:hyperlink r:id="rId5">',
    ]);
    expect(document).not.toMatch(/<w:hyperlink[^>]*>(?:(?!<\/w:hyperlink>).)*Run this/u);
    const relationships = await partOf(file, 'word/_rels/document.xml.rels');
    const link = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
    expect(relationships).toContain(
      `<Relationship Id="rId4" Type="${link}" Target="mailto:linnea.haverkamp@example.com"` +
        ' TargetMode="External"/>',
    );
    expect(relationships).toContain(
      `<Relationship Id="rId5" Type="${link}" Target="https://example.com/linnea?a=1&amp;b=2"` +
        ' TargetMode="External"/>',
    );
    expect(relationships.match(/<Relationship /gu)).toHaveLength(5);
  });

  it('writes text as XML holds it, with Word’s breaks and tabs, less what it can’t', async () => {
    const [line] = await paragraphsOf([
      paragraph([run('R&D <lead> "on call"\nBerth 4\tYstad\u0001')]),
    ]);

    expect(line).toContain(
      '<w:t xml:space="preserve">R&amp;D &lt;lead&gt; &quot;on call&quot;</w:t><w:br/>' +
        '<w:t xml:space="preserve">Berth 4</w:t><w:tab/>' +
        '<w:t xml:space="preserve">Ystad</w:t></w:r>',
    );
  });

  it('leaves out a paragraph with no words, keeping the space around it', async () => {
    const paragraphs = await paragraphsOf([
      paragraph([run('Summary')]),
      { kind: 'space', height: 3 },
      paragraph([run('  ')], { marker: [run('•')] }),
      { kind: 'space', height: 4 },
      paragraph([run('Kept the bridge watch.')]),
    ]);

    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[1]).toContain('<w:spacing w:before="140"');
  });

  it('writes one empty paragraph for a resume with nothing in it, as Word wants one', async () => {
    const document = await partOf(await docx([]), 'word/document.xml');

    expect(document).toContain('<w:body><w:p/><w:sectPr>');
  });

  it('sets the page’s size and margins from the column', async () => {
    const document = await partOf(await docx([paragraph([run('Linnea')])]), 'word/document.xml');

    expect(document).toContain(
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1080"' +
        ' w:bottom="1000" w:left="1080" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>',
    );
  });

  it('shades Banner’s header with its band, its sections starting the gap below it', async () => {
    const set = banner(LINNEA, INTER_FOR_TESTS);
    const paragraphs =
      (await partOf(await docxOf(set, FACES), 'word/document.xml')).match(/<w:p>.*?<\/w:p>/gu) ??
      [];
    const side = (name: string, space: number) =>
      `<w:${name} w:val="single" w:sz="2" w:space="${space}" w:color="1F3B57"/>`;
    // As far past the text as the band reaches, or Word's farthest, 31 points.
    const band =
      `<w:pBdr>${side('top', 31)}${side('left', 31)}${side('bottom', 24)}${side('right', 31)}` +
      '</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="1F3B57"/>';

    expect(paragraphs.slice(0, 3).every((each) => each.includes(band))).toBe(true);
    expect(paragraphs[3]).toContain('Summary');
    expect(paragraphs[3]).not.toContain('<w:shd');
    expect(paragraphs[3]).toContain('<w:spacing w:before="480"');
  });

  it('sets text the person adds in the typeface and size most of the resume is in', async () => {
    const serif = SOURCE_SERIF_FOR_TESTS.regular;
    const file = await docx([
      paragraph([run('Linnea Haverkamp', { size: 24 })]),
      paragraph([
        run('Deck officer on Baltic ferries for eight years.', { face: serif, size: 10.5 }),
      ]),
    ]);
    const styles = await partOf(file, 'word/styles.xml');

    expect(styles).toContain(
      '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Source Serif 4" w:hAnsi="Source Serif 4"' +
        ' w:eastAsia="Source Serif 4" w:cs="Source Serif 4"/><w:sz w:val="21"/>',
    );
    expect(await partOf(file, 'word/fontTable.xml')).toContain(
      '<w:font w:name="Inter"><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font>' +
        '<w:font w:name="Source Serif 4"><w:family w:val="roman"/>',
    );
  });

  it('names only the typefaces it uses', async () => {
    const fonts = await partOf(await docx([paragraph([run('Linnea')])]), 'word/fontTable.xml');

    expect(fonts).toContain('"Inter"');
    expect(fonts).not.toContain('Source Serif 4');
  });

  it('holds what each part is first, and its title as its one property', async () => {
    const file = await docxOf({ layout: LAYOUT, flows: { main: [] } }, FACES, {
      title: 'Linnea & Co',
    });

    expect(new TextDecoder().decode(file.subarray(30, 30 + 19))).toBe('[Content_Types].xml');
    expect(await partOf(file, 'docProps/core.xml')).toBe(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties' +
        ' xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
        ' xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Linnea &amp; Co</dc:title>' +
        '</cp:coreProperties>',
    );
    const untitled = await docx([]);
    expect(await partOf(untitled, 'docProps/core.xml')).not.toContain('<dc:title>');
    for (const part of [
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/settings.xml',
      'word/styles.xml',
    ]) {
      expect(await partOf(untitled, part)).toMatch(/^<\?xml /u);
    }
  });

  it('refuses a run in a face that isn’t one of its typefaces', async () => {
    const stray = { ...regular, files: [...regular.files] };

    await expect(docx([paragraph([run('Linnea', { face: stray })])])).rejects.toThrow(
      'A document’s face isn’t one of its typefaces.',
    );
  });
});
