/** The HTML entities people's words are written with, by name. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Words with their entities as the characters they stand for, each once: `&amp;lt;` is `&lt;`. */
export const inCharacters = (words: string): string =>
  words.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const point = /^#x/i.test(name)
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      // Past the last character there is, it's left as written: anyone writes these.
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

/** HTML as plain words: no tags, its entities as the characters they stand for. */
export const plainWords = (html: string): string =>
  inCharacters(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
