/*
 * A page's text, from its bytes. Most are in UTF-8. Older ones have a byte to a letter, or two in
 * Japanese, and mostly say so, but not all of them do.
 */

/** What a file can start with to say what it's in, over whatever else does. */
const MARKS: readonly (readonly [letters: string, mark: readonly number[]])[] = [
  ['utf-8', [0xef, 0xbb, 0xbf]],
  ['utf-16le', [0xff, 0xfe]],
  ['utf-16be', [0xfe, 0xff]],
];

const SAYS_LETTERS = /charset=["']?([\w-]+)/i;
/** In its own head, or in the first line of a file in XML. */
const HEAD_SAYS_LETTERS = /<meta[^>]+charset=["']?([\w-]+)|<\?xml[^>]+encoding=["']([\w-]+)/i;

/** What a page's letters are where it doesn't say, and they aren't in UTF-8: as browsers take them. */
const OLDER = 'windows-1252';

const countOf = (what: RegExp, text: string) => text.match(what)?.length ?? 0;

/** A reader of the letters that go by a name, where there are any. */
function readerOf(letters: string | undefined): TextDecoder | undefined {
  if (letters === undefined) return undefined;
  try {
    return new TextDecoder(letters);
  } catch {
    return undefined;
  }
}

/**
 * What a page's own head says its letters are, in its first 1,024 bytes. Not UTF-16, which some that
 * are in UTF-8 say: a head that can be read a byte at a time isn't in that.
 */
function readerInHead(bytes: Uint8Array): TextDecoder | undefined {
  const head = new TextDecoder(OLDER).decode(bytes.subarray(0, 1024));
  const [, inHead, inXml] = HEAD_SAYS_LETTERS.exec(head) ?? [];
  const reader = readerOf(inHead ?? inXml);
  return reader?.encoding.startsWith('utf-16') === true ? undefined : reader;
}

/**
 * A page as it's written, in the letters it says it's in: by the mark it starts with, its answer's
 * type, or its own head. One that says nothing is in UTF-8, unless more of its letters are broken in
 * that than whole: a single broken one can be in any page.
 */
export function textIn(bytes: Uint8Array, type: string | null): string {
  const [marked] = MARKS.find(([, mark]) => mark.every((byte, at) => bytes[at] === byte)) ?? [];
  const reader = readerOf(marked ?? SAYS_LETTERS.exec(type ?? '')?.[1]) ?? readerInHead(bytes);
  if (reader !== undefined) return reader.decode(bytes);
  const text = new TextDecoder().decode(bytes);
  const broken = countOf(/\ufffd/g, text);
  if (broken === 0 || broken <= countOf(/[^\0-\x7f\ufffd]/g, text)) return text;
  return new TextDecoder(OLDER).decode(bytes);
}
