import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { withMotion } from '../browser-test-motion';
import { Highlighter } from './Brand';

/*
 * A highlighted word sweeping in (SPEC 4.1's moments): the copies that draw it as the yellow
 * passes are there for the sweep alone, and the word draws itself after.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The highlighter's ink, as the browser gives a colour back. */
const INK = 'rgb(14, 15, 26)';

function show(word: ReactNode) {
  const host = document.createElement('p');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const put = (next: ReactNode) => {
    flushSync(() => {
      shown.render(createElement(Highlighter, { size: 'step', sweepAt: 2, children: next }));
    });
  };
  put(word);
  const highlight = () => host.querySelector('[data-sweep]');
  return {
    put,
    copies: () => highlight()?.querySelector('[aria-hidden="true"]') ?? null,
    /** The colour the word's own letters are drawn in. */
    fill: () => {
      const element = highlight();
      return element === null
        ? ''
        : getComputedStyle(element).getPropertyValue('-webkit-text-fill-color');
    },
    finish: () => {
      for (const animation of highlight()?.getAnimations({ subtree: true }) ?? []) {
        animation.finish();
      }
    },
  };
}

it('draws the word with its copies while it sweeps, and by itself once the sweep is done', async () => {
  await withMotion();
  const word = show('check.');
  expect(word.copies()).not.toBeNull();
  expect(word.fill()).toBe('rgba(0, 0, 0, 0)');
  // Each copy sweeps with the yellow, at the word's stagger, two in.
  expect(word.copies()?.children).toHaveLength(2);
  for (const copy of word.copies()?.children ?? []) {
    expect(getComputedStyle(copy).animationDelay).toBe('0.2s');
    expect(getComputedStyle(copy, '::after').animationDelay).toBe('0.2s');
  }

  word.finish();
  await expect.poll(word.copies).toBeNull();
  expect(word.fill()).toBe(INK);
});

it('never sweeps again when the word turns into something else and back', () => {
  // The profile step's count, as a fix lands: a number rolling out and in, then text again.
  const word = show('3.');
  word.put(createElement('span', null, '2.'));
  word.put('2.');
  expect(word.copies()).toBeNull();
  expect(word.fill()).toBe(INK);
});
