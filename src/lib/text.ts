/**
 * A line with a capital at its start, as sentence case has it: "your endpoint is busy" reads
 * "Your endpoint is busy", for a line that starts with a name a sentence carries lowercase. Only
 * fillfree's own name stays lowercase there (DESIGN.md section 4).
 */
export function capitalized(line: string): string {
  return line.startsWith('fillfree') ? line : line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The dot between two things said in a row, as "Harbour Ferries · Rotterdam". The space before it
 * doesn't break, so no line starts with the dot; where the words wrap, they wrap after it.
 */
export const DOT = '\u00a0· ';

/**
 * Words said as one, as a date ("Tue, Dec 22") or a time ("2:00 PM"): their spaces don't break, so
 * a line never ends inside them. A space that already doesn't break stays as it is.
 */
export const asOne = (words: string): string => words.replace(/ /g, '\u00a0');

/**
 * A range, said as one: "2:00 PM to 2:45 PM", "£40,000 to £50,000". Its "to" is held to both ends,
 * so a line breaks before the range or after it, never inside.
 */
export const range = (from: string, to: string): string => `${from}\u00a0to\u00a0${to}`;

/**
 * `words` in at most `most` characters: whole where they fit, else cut at the end of a word with
 * "…", and no comma or stop left before it, so a person never reads half a word ("crewing th…").
 * Where ending on a word would keep less than half the room, as a long link after a short label
 * would ("Timetable: https://…"), it's cut where it falls.
 */
export function cutAtWord(words: string, most: number): string {
  if (words.length <= most) return words;
  const room = words.slice(0, most - 1);
  // Where the next character is a space, the room ends on a whole word.
  const atWord = /\s/u.test(words.charAt(most - 1)) ? room.length : room.search(/\s+\S*$/u);
  const end = atWord >= room.length / 2 ? atWord : room.length;
  return `${room.slice(0, end).replace(/[\s,;:.]+$/u, '')}…`;
}
