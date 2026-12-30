/** The HTML entities people's words are written with, by name. */
const ENTITIES: ReadonlyMap<string, string> = new Map(
  Object.entries({
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    ndash: '–',
    mdash: '\u2014',
    hellip: '…',
    middot: '·',
    bull: '•',
    laquo: '«',
    raquo: '»',
    rarr: '→',
    minus: '−',
    times: '×',
    deg: '°',
    euro: '€',
    copy: '©',
    reg: '®',
    trade: '™',
    // Where a word can be broken at the end of a line.
    shy: '\u00ad',
    aelig: 'æ',
    AElig: 'Æ',
    oslash: 'ø',
    Oslash: 'Ø',
    szlig: 'ß',
  }),
);

/** The marks on letters, by HTML's names for them: "&eacute;" is an e with an acute one. */
const MARKS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    grave: '\u0300',
    acute: '\u0301',
    circ: '\u0302',
    tilde: '\u0303',
    uml: '\u0308',
    ring: '\u030a',
    caron: '\u030c',
    cedil: '\u0327',
  }),
);
/** The letter an entity names with its mark, if that's what it is. */
function marked(name: string): string | undefined {
  const mark = MARKS.get(name.slice(1));
  return mark === undefined ? undefined : `${name.slice(0, 1)}${mark}`.normalize('NFC');
}

const WINDOWS = new TextDecoder('windows-1252');
/**
 * A character by its number, as HTML reads it. Older sites write some by the numbers they have on
 * Windows, where 146 is ’. Its 256 are everyone's but for those from 128 to 159, which are signs for
 * a machine that nobody writes.
 */
export const characterOf = (point: number): string =>
  point <= 0xff ? WINDOWS.decode(Uint8Array.of(point)) : String.fromCodePoint(point);

/** Words with their entities as the characters they stand for, each once: `&amp;lt;` is `&lt;`. */
export const inCharacters = (words: string): string =>
  words.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const point = /^#x/i.test(name)
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      // Past the last character there is, it's left as written: anyone writes these.
      return point <= 0x10ffff ? characterOf(point) : whole;
    }
    // As it's written first, as a letter's name has its case: then any way, for "&AMP;".
    return ENTITIES.get(name) ?? ENTITIES.get(name.toLowerCase()) ?? marked(name) ?? whole;
  });

/** HTML as plain words: no tags, its entities as the characters they stand for. */
export function plainWords(html: string): string {
  // A tag is looked for only where one can end: a page of "<" would take minutes otherwise.
  const end = html.lastIndexOf('>') + 1;
  const words = html.slice(0, end).replace(/<[^>]*>/g, ' ') + html.slice(end);
  return inCharacters(words).replace(/\s+/g, ' ').trim();
}
