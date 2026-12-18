import { expect } from 'vitest';

/** For a browser test: what's drawn over a draft's box while the draft lands, if anything is. */
export const overOf = (box: Element) => {
  const next = box.nextElementSibling;
  return next instanceof HTMLElement && next.getAttribute('aria-hidden') === 'true' ? next : null;
};

/** The words that start a line in a box: where its line count grows, as its words are added. */
function boxStarts(box: HTMLTextAreaElement) {
  const words = box.value.split(' ');
  const bare = box.cloneNode(true) as HTMLTextAreaElement;
  Object.assign(bare.style, { height: '0', minHeight: '0' });
  box.after(bare);
  const style = getComputedStyle(bare);
  const lines = (value: string) => {
    bare.value = value;
    const height =
      bare.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return Math.round(height / parseFloat(style.lineHeight));
  };
  const starts: string[] = [];
  let had = 1;
  words.forEach((word, index) => {
    const has = lines(words.slice(0, index + 1).join(' '));
    if (has > had) starts.push(word);
    had = has;
  });
  bare.remove();
  return starts;
}

/** The words that start a line as drawn: where a word's first letter is lower than the last's. */
function drawnStarts(mark: Element) {
  const text = mark.firstChild;
  if (!(text instanceof Text)) throw new Error('no words in the mark');
  const starts: string[] = [];
  let at = 0;
  let above: number | undefined;
  for (const word of text.data.split(' ')) {
    const letter = document.createRange();
    letter.setStart(text, at);
    letter.setEnd(text, at + 1);
    const top = letter.getBoundingClientRect().top;
    if (above !== undefined && top > above) starts.push(word);
    above = top;
    at += word.length + 1;
  }
  return starts;
}

/**
 * For a browser test: the draft landing over its box breaks its lines where the box does, each
 * line its own mark, and it has more than one.
 */
export function expectLandsInItsLines(box: HTMLTextAreaElement, mark: Element) {
  const starts = boxStarts(box);
  expect(starts.length).toBeGreaterThan(0);
  expect(drawnStarts(mark)).toEqual(starts);
  expect(mark.getClientRects()).toHaveLength(starts.length + 1);
}
