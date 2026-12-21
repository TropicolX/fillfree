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

/** For a browser test: the marks a draft is written in with over its box, one a line. */
export const marksOf = (over: Element) =>
  [...over.children].filter((child) => child instanceof HTMLSpanElement);

/**
 * For a browser test: the draft written in over its box breaks its lines where the box does, each
 * line its own mark on a line of its own, one under the other, and it has more than one.
 */
export function expectLandsInItsLines(box: HTMLTextAreaElement, over: Element) {
  const starts = boxStarts(box);
  expect(starts.length).toBeGreaterThan(0);
  const marks = marksOf(over);
  expect(marks.slice(1).map((mark) => mark.textContent.split(' ')[0])).toEqual(starts);
  const lineHeight = parseFloat(getComputedStyle(box).lineHeight);
  const top = marks[0]?.getBoundingClientRect().top ?? NaN;
  marks.forEach((mark, index) => {
    expect(mark.getClientRects()).toHaveLength(1);
    expect(mark.getBoundingClientRect().top - top).toBeCloseTo(index * lineHeight, 0);
  });
  expect(over.textContent).toBe(box.value);
}
