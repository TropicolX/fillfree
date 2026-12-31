/*
 * A page's text, from its bytes. Most are in UTF-8. Older ones have a byte to a letter, or two in
 * Japanese, and mostly say so, but not all of them do.
 */

const SAYS_LETTERS = /charset=["']?([\w-]+)/i;
/** In its own head, or in the first line of a file in XML. */
const HEAD_SAYS_LETTERS = /<meta[^>]+charset=["']?([\w-]+)|<\?xml[^>]+encoding=["']([\w-]+)/i;

/** What a page's letters are where it doesn't say, and they aren't in UTF-8: as browsers take them. */
const OLDER = 'windows-1252';

const countOf = (what: RegExp, text: string) => text.match(what)?.length ?? 0;

/**
 * A page as it's written, in the letters it says it's in: its answer's type does, or its own head,
 * in the first 1,024 bytes. One that says nothing is in UTF-8, unless more of its letters are broken
 * in that than whole: a single broken one can be in any page.
 */
export function textIn(bytes: Uint8Array, type: string | null): string {
  const head = new TextDecoder(OLDER).decode(bytes.subarray(0, 1024));
  const [, inHead, inXml] = HEAD_SAYS_LETTERS.exec(head) ?? [];
  const said = SAYS_LETTERS.exec(type ?? '')?.[1] ?? inHead ?? inXml;
  if (said !== undefined) {
    try {
      return new TextDecoder(said).decode(bytes);
    } catch {
      // No letters there are.
    }
  }
  const text = new TextDecoder().decode(bytes);
  const broken = countOf(/\ufffd/g, text);
  if (broken === 0 || broken <= countOf(/[^\0-\x7f\ufffd]/g, text)) return text;
  return new TextDecoder(OLDER).decode(bytes);
}
