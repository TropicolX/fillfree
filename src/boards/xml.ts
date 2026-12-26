import { inCharacters } from '../feed/plain-words';

/*
 * A board's answer in XML, read where there's no page to read it: Chrome's background has no parser
 * of its own, and nor does the job board's collector.
 */

/** An element: its name, with no prefix, the ones it holds, and its own words as they read. */
export interface XmlElement {
  name: string;
  holds: XmlElement[];
  words: string;
}

/** What a file is made of: words given as they are, a comment or the like, a tag, or words. */
const PIECE =
  /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<(\/?)(?:[^\s/>:]+:)?([^\s/>]+)(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>|[^<]+/g;

/**
 * A file in XML as its outermost element, or nothing where it isn't whole: one cut short would look
 * like one that says less.
 */
export function readXml(file: string): XmlElement | undefined {
  const top: XmlElement = { name: '', holds: [], words: '' };
  const open = [top];
  for (const [piece, asIs, closes, name, alone] of file.matchAll(PIECE)) {
    const here = open.at(-1) ?? top;
    if (asIs !== undefined) here.words += asIs;
    else if (name === undefined) {
      if (!piece.startsWith('<')) here.words += inCharacters(piece);
    } else if (closes === '/') {
      if (here.name !== name) return undefined;
      open.pop();
    } else {
      const element: XmlElement = { name, holds: [], words: '' };
      here.holds.push(element);
      if (alone !== '/') open.push(element);
    }
  }
  return open.length === 1 ? top.holds[0] : undefined;
}

/** The elements of a name that one holds itself. */
export const allIn = (element: XmlElement | undefined, name: string): XmlElement[] =>
  element?.holds.filter((one) => one.name === name) ?? [];

/** What the first of a name says, or nothing: "". */
export const saidIn = (element: XmlElement | undefined, name: string): string =>
  allIn(element, name)[0]?.words.trim() ?? '';
