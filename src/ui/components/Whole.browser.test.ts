import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Address } from './Whole';
import { splitAtHyphens } from './whole.fixture';

/* An address's names joined by hyphens, kept whole (DESIGN.md section 5.2). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/**
 * A sentence naming `address`, in a box whose width a test sets. The box breaks a word anywhere
 * it must, as every box that shows an address does.
 */
function sentence(address: string) {
  const host = document.createElement('p');
  host.style.font = 'var(--type-body)';
  host.style.overflowWrap = 'anywhere';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(['Allow fillfree on ', createElement(Address, { children: address }), '?']);
  });
  return host;
}

it('moves a name joined by hyphens to the next line whole, while it fits a line', () => {
  const host = sentence('careers.practice-studio.example');
  const name = host.querySelector('span');
  if (name === null) throw new Error('No name kept whole');

  const split: string[] = [];
  for (let width = 140; width <= 400; width += 1) {
    host.style.width = `${String(width)}px`;
    split.push(...splitAtHyphens(host).map((word) => `${word} at ${String(width)}px`));
  }
  expect(name.textContent).toBe('practice-studio');
  expect(split).toEqual([]);
});

it('leaves a name too long to keep whole to break at its hyphens, so it never runs past the line', () => {
  const host = sentence('linkedin.com/in/ama-mensah-harbour-ferries-crossing-lead');

  for (const width of [160, 200, 240]) {
    host.style.width = `${String(width)}px`;
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
  }
});
