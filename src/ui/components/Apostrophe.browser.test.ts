import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { apostrophesApart } from './Apostrophe';

/* An apostrophe in the hero's type, set apart from the letters either side. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** `text` as a hero, in its type and tracking. */
function hero(text: string) {
  const host = document.createElement('h1');
  host.style.font = 'var(--type-hero)';
  host.style.letterSpacing = 'var(--type-hero-tracking)';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement('span', null, apostrophesApart(text)));
  });
  return host;
}

/** The box of the letter just before or after `apostrophe`, in the text beside it. */
function letterBeside(apostrophe: Element, side: 'before' | 'after') {
  const text = side === 'before' ? apostrophe.previousSibling : apostrophe.nextSibling;
  const words = text?.textContent ?? '';
  if (text === null || words === '') throw new Error(`Nothing ${side} it`);
  const letter = document.createRange();
  const at = side === 'before' ? words.length - 1 : 0;
  letter.setStart(text, at);
  letter.setEnd(text, at + 1);
  return letter.getBoundingClientRect();
}

it('keeps the words as written, curled apostrophes and straight', () => {
  const shown = hero("you’re set, D’Andre. It isn't O'Brien.");

  expect(shown.textContent).toBe("you’re set, D’Andre. It isn't O'Brien.");
  expect(shown.querySelectorAll('span > span')).toHaveLength(4);
  expect(apostrophesApart('set.')).toBe('set.');
});

it('sets each apostrophe apart from the letters either side, by its room', () => {
  const shown = hero("you’re set, D'Andre.");
  const size = parseFloat(getComputedStyle(shown).fontSize);
  const apostrophes = [...shown.querySelectorAll('span > span')];

  expect(apostrophes).toHaveLength(2);
  for (const apostrophe of apostrophes) {
    const box = apostrophe.getBoundingClientRect();
    const before = box.left - letterBeside(apostrophe, 'before').right;
    const after = letterBeside(apostrophe, 'after').left - box.right;
    // --type-apostrophe-room, either side.
    expect(before).toBeCloseTo(0.04 * size, 0);
    expect(after).toBeCloseTo(0.04 * size, 0);
  }
});
