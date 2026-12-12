import type { Typeface } from './typefaces';
import type { ZipFile } from './zip-writer';

/*
 * The files a Word document is made of around its text: what each part is, how they're tied
 * together, its styles, its settings, the fonts it names and its properties. Each is written whole,
 * with nothing in it of when or by what it was made.
 */

/** Each typeface's name, as Word looks for it, and the kind of face it sets where it lacks it. */
export const FAMILIES: Readonly<
  Record<Typeface, { readonly name: string; readonly kind: string }>
> = {
  inter: { name: 'Inter', kind: 'swiss' },
  'source-serif': { name: 'Source Serif 4', kind: 'roman' },
};

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const OPEN_XML = 'application/vnd.openxmlformats';
const WORD = `${OPEN_XML}-officedocument.wordprocessingml`;

/** An XML file's first line. */
export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Characters XML can't hold: controls other than tab and line breaks, and halves of a pair. */
const UNWRITABLE = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** Text written into XML, as an element's text or an attribute's value. */
export const escaped = (text: string): string =>
  text
    .replace(UNWRITABLE, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const CONTENT_TYPES = [
  XML,
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
  `<Default Extension="rels" ContentType="${OPEN_XML}-package.relationships+xml"/>`,
  '<Default Extension="xml" ContentType="application/xml"/>',
  `<Override PartName="/word/document.xml" ContentType="${WORD}.document.main+xml"/>`,
  `<Override PartName="/word/styles.xml" ContentType="${WORD}.styles+xml"/>`,
  `<Override PartName="/word/settings.xml" ContentType="${WORD}.settings+xml"/>`,
  `<Override PartName="/word/fontTable.xml" ContentType="${WORD}.fontTable+xml"/>`,
  `<Override PartName="/docProps/core.xml" ContentType="${OPEN_XML}-package.core-properties+xml"/>`,
  '</Types>',
].join('');

const ROOT_RELATIONSHIPS = [
  XML,
  `<Relationships xmlns="${PACKAGE}">`,
  `<Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>`,
  `<Relationship Id="rId2" Type="${PACKAGE}/metadata/core-properties" Target="docProps/core.xml"/>`,
  '</Relationships>',
].join('');

const SETTINGS = [
  XML,
  `<w:settings xmlns:w="${W}"><w:defaultTabStop w:val="720"/><w:compat>`,
  '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word"',
  ' w:val="15"/></w:compat></w:settings>',
].join('');

/** The relationship id of the document's first link: after its styles, settings and font table. */
export const FIRST_LINK = 4;

/** The document's ties to its other parts, and to the addresses its links open, by their ids. */
const relationshipsOf = (links: ReadonlyMap<string, string>): string =>
  [
    XML,
    `<Relationships xmlns="${PACKAGE}">`,
    `<Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/>`,
    `<Relationship Id="rId2" Type="${R}/settings" Target="settings.xml"/>`,
    `<Relationship Id="rId3" Type="${R}/fontTable" Target="fontTable.xml"/>`,
    ...[...links].map(
      ([address, id]) =>
        `<Relationship Id="${id}" Type="${R}/hyperlink" Target="${escaped(address)}"` +
        ' TargetMode="External"/>',
    ),
    '</Relationships>',
  ].join('');

/** A run's typeface, as each of Word's four kinds of text takes it. */
export const fontsOf = (typeface: Typeface): string => {
  const { name } = FAMILIES[typeface];
  return `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${name}" w:cs="${name}"/>`;
};

/**
 * The styles: text the person adds in the typeface and size most of the resume is in, and Title
 * and Heading 1 as Word's own, for the name and each section's heading. Everything else of a
 * paragraph's look is set on it.
 */
function stylesOf(typeface: Typeface, size: number): string {
  const halves = Math.round(size * 2);
  const style = (id: string, name: string, more = '') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>` +
    `<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>${more}</w:style>`;
  return [
    XML,
    `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>${fontsOf(typeface)}`,
    `<w:sz w:val="${halves}"/><w:szCs w:val="${halves}"/></w:rPr></w:rPrDefault>`,
    '<w:pPrDefault><w:pPr><w:widowControl/>',
    '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>',
    '</w:docDefaults>',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>',
    '<w:qFormat/></w:style>',
    style('Title', 'Title'),
    style('Heading1', 'heading 1', '<w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr>'),
    '</w:styles>',
  ].join('');
}

/** The typefaces the document names, each with the kind of face to set where it's missing. */
const fontTableOf = (typefaces: readonly Typeface[]): string =>
  [
    XML,
    `<w:fonts xmlns:w="${W}">`,
    ...typefaces.map((typeface) => {
      const { name, kind } = FAMILIES[typeface];
      const family = `<w:family w:val="${kind}"/>`;
      return `<w:font w:name="${name}">${family}<w:pitch w:val="variable"/></w:font>`;
    }),
    '</w:fonts>',
  ].join('');

/** The document's properties: its title, where it has one, and nothing else. */
const coreOf = (title: string | undefined): string =>
  [
    XML,
    '<cp:coreProperties',
    ' xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"',
    ' xmlns:dc="http://purl.org/dc/elements/1.1/">',
    title === undefined ? '' : `<dc:title>${escaped(title)}</dc:title>`,
    '</cp:coreProperties>',
  ].join('');

/** What a Word document holds besides its text's own part. */
export interface Package {
  /** `word/document.xml`, whole. */
  readonly document: string;
  /** Each address the document's links open, and the relationship id its links name. */
  readonly links: ReadonlyMap<string, string>;
  readonly title?: string;
  /** The typefaces its text is in, and the typeface and size most of it is in. */
  readonly used: readonly Typeface[];
  readonly typeface: Typeface;
  readonly size: number;
}

/** A Word document's files, in the order a zip of them holds them: what each part is first. */
export function filesOf({ document, links, title, used, typeface, size }: Package): ZipFile[] {
  const encode = (text: string) => new TextEncoder().encode(text);
  return [
    { name: '[Content_Types].xml', bytes: encode(CONTENT_TYPES) },
    { name: '_rels/.rels', bytes: encode(ROOT_RELATIONSHIPS) },
    { name: 'docProps/core.xml', bytes: encode(coreOf(title)) },
    { name: 'word/document.xml', bytes: encode(document) },
    { name: 'word/_rels/document.xml.rels', bytes: encode(relationshipsOf(links)) },
    { name: 'word/styles.xml', bytes: encode(stylesOf(typeface, size)) },
    { name: 'word/settings.xml', bytes: encode(SETTINGS) },
    { name: 'word/fontTable.xml', bytes: encode(fontTableOf(used)) },
  ];
}
