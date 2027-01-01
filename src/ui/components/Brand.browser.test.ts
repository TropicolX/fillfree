import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { cdp, server } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ending, withMotion } from '../browser-test-motion';
import { Filling, Highlighter } from './Brand';

/*
 * A highlighted word sweeping in (SPEC 4.1's moments): the copies that draw it as the yellow
 * passes are there for the sweep alone, and the word draws itself after. And the mark at work.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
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

/** The mark at work, in type of `size`, on a brand ground or a panel. */
function wait(size: string, surface?: string) {
  const host = document.createElement('p');
  host.style.fontSize = size;
  if (surface !== undefined) host.dataset['surface'] = surface;
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Filling));
  });
  const mark = host.firstElementChild ?? host;
  const field = mark.firstElementChild ?? mark;
  return {
    mark,
    moving: () => mark.getAnimations({ subtree: true }),
    fill: () => getComputedStyle(field, '::before').clipPath,
    caret: () => getComputedStyle(field, '::after'),
  };
}

it('fills the mark for as long as it’s there, as big as its type, and says nothing', async () => {
  const { mark, moving, fill } = wait('20px');
  expect(mark.getAttribute('aria-hidden')).toBe('true');
  expect(mark.textContent).toBe('');
  const { width, height } = mark.getBoundingClientRect();
  expect([width, height]).toEqual([38, 20]);
  // With less motion it stands part filled.
  expect(moving()).toEqual([]);
  expect(fill()).toMatch(/^inset\(0px 45% 0px 0px/u);

  await withMotion();
  expect(moving()).toHaveLength(3);
  // None comes to an end by itself, so none is ended as what a press set off is.
  expect(ending(document)).toEqual([]);
  // Written in goes, and full when its field is done.
  const filled = (at: number) => {
    for (const each of moving()) {
      each.pause();
      each.currentTime = at;
    }
    return /inset\(0px(?: ([\d.]+)%)?/u.exec(fill())?.[1] ?? '0';
  };
  expect([0, 600, 870, 1200].map(filled)).toEqual(['100', '62', '24', '0']);
});

it('has the logo’s own colours on a brand ground, where its edge is its white field', () => {
  // In dark, where a panel's own ink is light.
  document.documentElement.dataset['theme'] = 'dark';
  const { mark, caret } = wait('20px', 'brand');
  expect(getComputedStyle(mark).backgroundColor).toBe('rgb(255, 255, 255)');
  expect(caret().backgroundColor).toBe(INK);
});

it.runIf(server.browser === 'chromium')(
  'keeps its edge and its fill where the system forces its colours, on a brand ground too',
  async () => {
    const forced = async (value: 'active' | 'none', scheme: 'dark' | 'light') => {
      const features = [
        { name: 'forced-colors', value },
        { name: 'prefers-reduced-motion', value: 'reduce' },
        { name: 'prefers-color-scheme', value: scheme },
      ];
      await cdp().send('Emulation.setEmulatedMedia', { features });
    };
    const ink = document.createElement('p');
    ink.style.color = 'canvastext';
    const { mark, caret } = wait('20px', 'brand');
    document.body.append(ink);
    try {
      for (const scheme of ['light', 'dark'] as const) {
        await forced('active', scheme);
        const { color } = getComputedStyle(ink);
        expect(getComputedStyle(mark).boxShadow).toContain(color);
        expect(getComputedStyle(mark).backgroundColor).toBe('rgba(0, 0, 0, 0)');
        expect(caret().backgroundColor).toBe(color);
      }
    } finally {
      await forced('none', 'light');
    }
  },
);
