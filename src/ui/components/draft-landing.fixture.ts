import { expect, onTestFinished } from 'vitest';

/** For a browser test: what's drawn over a draft's box while the draft lands, if anything is. */
export const overOf = (box: Element) =>
  [...(box.parentElement?.children ?? [])].find(
    (each): each is HTMLDivElement =>
      each instanceof HTMLDivElement &&
      each.getAttribute('aria-hidden') === 'true' &&
      !each.hasAttribute('data-strokes'),
  ) ?? null;

/**
 * The words that start a line in a box, where it gets taller as its words are added, and how tall
 * each line is.
 */
function boxStarts(box: HTMLTextAreaElement) {
  const words = box.value.split(' ');
  const bare = box.cloneNode(true) as HTMLTextAreaElement;
  // Its own width, out of any row the box shares.
  const width = `${String(box.offsetWidth)}px`;
  Object.assign(bare.style, { height: '0', minHeight: '0', position: 'absolute', width });
  box.after(bare);
  const style = getComputedStyle(bare);
  const tall = (value: string) => {
    bare.value = value;
    return bare.scrollHeight;
  };
  const starts: string[] = [];
  const one = tall(words[0] ?? '');
  let had = one;
  words.forEach((word, index) => {
    const has = tall(words.slice(0, index + 1).join(' '));
    if (has > had) starts.push(word);
    had = has;
  });
  // The type's own, or where it leaves it to the font, what the lines came to.
  const lineHeight = parseFloat(style.lineHeight) || (had - one) / starts.length;
  bare.remove();
  return { starts, lineHeight };
}

/**
 * For a browser test: the marks a draft is written in with over its box, one a line, its words in
 * a span of their own. A line that was there before has none.
 */
export const marksOf = (over: Element) =>
  [...over.children].filter(
    (child): child is HTMLSpanElement =>
      child instanceof HTMLSpanElement && child.firstElementChild !== null,
  );

/** For a browser test: where the words of each line drawn over a draft's box start. */
export const wordStartsOf = (over: Element) =>
  [...over.querySelectorAll('span:not(:has(span))')].map((words) => {
    const range = document.createRange();
    range.selectNodeContents(words);
    return range.getBoundingClientRect().left;
  });

/**
 * For a browser test: the draft written in over its box breaks its lines where the box does, each
 * line its own mark on a line of its own, one under the other, and it has more than one.
 */
export function expectLandsInItsLines(box: HTMLTextAreaElement, over: Element) {
  const { starts, lineHeight } = boxStarts(box);
  expect(starts.length).toBeGreaterThan(0);
  const marks = marksOf(over);
  expect(marks.slice(1).map((mark) => mark.textContent.split(' ')[0])).toEqual(starts);
  const top = marks[0]?.getBoundingClientRect().top ?? NaN;
  marks.forEach((mark, index) => {
    expect(mark.getClientRects()).toHaveLength(1);
    expect(mark.getBoundingClientRect().top - top).toBeCloseTo(index * lineHeight, 0);
    // Clear of the line over it, whose letters' tails it would cover.
    const over = marks[index - 1]?.getBoundingClientRect().bottom ?? -Infinity;
    expect(mark.getBoundingClientRect().top).toBeGreaterThan(over - 0.5);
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
