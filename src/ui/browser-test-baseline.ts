/*
 * For a browser test that checks two runs of words read as one line: where each sits. A run's
 * baseline is the bottom of its glyphs' box less its font's descent, the descent measured on a
 * scratch line in the same face and size (the browser rounds it there, as it does in the row), so
 * nothing is added to the row being measured.
 */

/** The text node in `root` with these words in it. */
export function wordsIn(root: Element, words: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text && node.data.includes(words)) return node;
  }
  throw new Error(`No “${words}” in ${root.tagName}`);
}

/** The baseline of a run's last line, in the page's pixels, and the size of its type. */
export function lineOf(words: Text): { baseline: number; size: number } {
  const style = getComputedStyle(words.parentElement ?? document.body);
  const range = document.createRange();
  range.selectNodeContents(words);
  const last = [...range.getClientRects()].at(-1);
  if (last === undefined) throw new Error(`“${words.data}” isn’t drawn`);
  return { baseline: last.bottom - descentOf(style), size: Number.parseFloat(style.fontSize) };
}

/** How far a face's glyph box runs below its baseline, at its size. */
function descentOf({ fontFamily, fontWeight, fontStyle, fontSize }: CSSStyleDeclaration): number {
  const line = document.createElement('div');
  Object.assign(line.style, {
    position: 'absolute',
    top: '0',
    left: '-9999px',
    fontFamily,
    fontWeight,
    fontStyle,
    fontSize,
    lineHeight: 'normal',
    whiteSpace: 'nowrap',
  });
  const words = document.createTextNode('Hx');
  // An empty inline block sits with its bottom on the baseline.
  const mark = document.createElement('span');
  Object.assign(mark.style, { display: 'inline-block', width: '0', height: '0' });
  line.append(words, mark);
  document.body.append(line);
  const range = document.createRange();
  range.selectNodeContents(words);
  const descent = range.getBoundingClientRect().bottom - mark.getBoundingClientRect().bottom;
  line.remove();
  return descent;
}
