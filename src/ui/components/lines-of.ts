/** A line of some words as what holds them breaks it: its words, then the spaces it ends on, and how. */
export interface Line {
  words: string;
  /** The spaces after the words, and the line's own end where the words have one there. */
  after: string;
  /** Whether the line breaks there by itself, the words going on (a `<br>` holds it). */
  wraps: boolean;
}

/**
 * Some words' lines where what holds them breaks them, from where each letter is drawn: a letter
 * below the last starts a line, spaces staying on the line they end, as a box hangs them there.
 */
export function linesOf(text: Text): Line[] {
  const lines: Line[] = [];
  let words = '';
  let after = '';
  let above: number | undefined;
  const letter = document.createRange();
  for (let at = 0; at < text.data.length; at += 1) {
    const char = text.data.charAt(at);
    if (char === '\n') {
      lines.push({ words, after: after + char, wraps: false });
      [words, after, above] = ['', '', undefined];
      continue;
    }
    if (/\s/u.test(char)) {
      after += char;
      continue;
    }
    letter.setStart(text, at);
    letter.setEnd(text, at + 1);
    const drawn = letter.getClientRects()[0];
    if (drawn !== undefined) {
      if (above !== undefined && drawn.top > above + drawn.height / 2) {
        lines.push({ words, after, wraps: true });
        [words, after] = ['', ''];
      }
      above = drawn.top;
    }
    words += after + char;
    after = '';
  }
  lines.push({ words, after, wraps: false });
  return lines;
}
