import { expect, onTestFinished } from 'vitest';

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

/** What follows a draft's box in its card: its notes, then the row with "Use this". */
export function followingOf(box: Element): HTMLElement[] {
  const after: HTMLElement[] = [];
  for (let next = box.nextElementSibling; next instanceof HTMLElement;) {
    if (next !== overOf(box)) after.push(next);
    if ([...next.querySelectorAll('button')].some((each) => each.textContent === 'Use this')) {
      return after;
    }
    next = next.nextElementSibling;
  }
  throw new Error('no "Use this" after the box');
}

/**
 * For a browser test: a draft takes a minute to be written in while the test runs, so it's still
 * being written however slow the machine is.
 */
export function writtenSlowly() {
  const { style } = document.documentElement;
  style.setProperty('--moment-letter', '10s');
  style.setProperty('--moment-write', '60s');
  onTestFinished(() => {
    style.removeProperty('--moment-letter');
    style.removeProperty('--moment-write');
  });
}

/** Writes the rest of the draft over `box` in at once, its marks still to wipe off. */
export async function lastLineWritten(box: Element) {
  const over = overOf(box);
  if (over === null) throw new Error('nothing over the box');
  const typed = marksOf(over).flatMap((mark) =>
    mark
      .getAnimations()
      .filter(
        (animation) =>
          animation instanceof CSSAnimation && animation.animationName.includes('typed'),
      ),
  );
  for (const animation of typed) animation.finish();
  await Promise.all(typed.map(({ finished }) => finished));
}

/** For a browser test: how each step of a card comes in from here on, in order. */
export function stepsIn() {
  const came: string[] = [];
  const heard = ({ animationName }: AnimationEvent) => {
    const step = /onward|back/u.exec(animationName)?.[0];
    if (step !== undefined) came.push(step);
  };
  document.addEventListener('animationstart', heard);
  onTestFinished(() => {
    document.removeEventListener('animationstart', heard);
  });
  return came;
}
