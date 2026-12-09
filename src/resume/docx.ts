import { ResumeError, type ResumeLine } from './text';
import { readZipEntry } from './zip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/** Markup compatibility: Word writes a text box twice, the second copy for older readers. */
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/** A paragraph style that marks a heading: Word's built-in Title and Heading 1 to 9. */
const HEADING_STYLE = /^(title|heading\d?)$/i;

const on = (toggle: Element | undefined) => {
  const value = toggle?.getAttributeNS(W, 'val');
  return toggle !== undefined && value !== '0' && value !== 'false';
};

/** The nearest enclosing element with this Word name, if any. */
function enclosing(element: Element, namespace: string, name: string): Element | undefined {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    if (node.namespaceURI === namespace && node.localName === name) return node;
  }
  return undefined;
}

const child = (element: Element, name: string) =>
  Array.from(element.children).find((node) => node.namespaceURI === W && node.localName === name);

/**
 * A Word resume's lines (SPEC 4.2), in document order: each paragraph, table cells included, split
 * at its line breaks, with tabs kept (they often sit between a role and its dates).
 */
export async function readDocx(file: Uint8Array): Promise<ResumeLine[]> {
  const xml = await readZipEntry(file, 'word/document.xml').catch(() => undefined);
  if (xml === undefined) {
    throw new ResumeError('unreadable', "fillfree couldn't open that Word file.");
  }
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new ResumeError(
      'unreadable',
      "fillfree couldn't read that Word file. It may be damaged.",
    );
  }
  const lines: ResumeLine[] = [];
  for (const paragraph of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
    // The copy of a text box kept for older readers repeats the one already read.
    if (enclosing(paragraph, MC, 'Fallback') !== undefined) continue;
    const style = child(child(paragraph, 'pPr') ?? paragraph, 'pStyle')?.getAttributeNS(W, 'val');
    let text = '';
    let boldChars = 0;
    for (const run of Array.from(paragraph.getElementsByTagNameNS(W, 'r'))) {
      // A text box sits inside a run, with paragraphs of its own: they're read as themselves.
      if (enclosing(run, W, 'p') !== paragraph) continue;
      let runText = '';
      for (const part of Array.from(run.children)) {
        if (part.namespaceURI !== W) continue;
        if (part.localName === 't') runText += part.textContent;
        else if (part.localName === 'tab') runText += '\t';
        else if (part.localName === 'br' || part.localName === 'cr') runText += '\n';
      }
      const properties = child(run, 'rPr');
      if (properties !== undefined && on(child(properties, 'b'))) {
        boldChars += runText.replace(/\s/g, '').length;
      }
      text += runText;
    }
    const visible = text.replace(/\s/g, '').length;
    for (const line of text.split('\n')) {
      const trimmed = line.replace(/^[ ]+|[ ]+$/g, '');
      if (trimmed.replace(/\s/g, '') === '') continue;
      lines.push({
        text: trimmed,
        heading: style !== undefined && style !== null && HEADING_STYLE.test(style),
        bold: visible > 0 && boldChars === visible,
      });
    }
  }
  return lines;
}
