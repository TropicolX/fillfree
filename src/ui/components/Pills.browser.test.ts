import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Pills } from './Pills';
import { TickPills } from './TickPills';

/*
 * Pill answers keep the check's room while it's away, so picking or ticking one never rewraps its
 * words and moves what's under it. Each pill here is just wide enough for its words at rest, as a
 * queue's narrower card makes "Hispanic or Latino".
 */

const CHOICES = [
  { id: 'hispanic', words: 'Hispanic or Latino' },
  { id: 'white', words: 'White' },
];

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  host = undefined;
  document.body.replaceChildren();
});

function show(element: ReactElement) {
  if (host === undefined) {
    host = document.createElement('div');
    host.style.width = '2000px';
    document.body.append(host);
    root = createRoot(host);
  }
  flushSync(() => {
    root?.render(element);
  });
}

/** The first pill and its words. */
function first() {
  const pill = host?.querySelector('button');
  const words = pill?.querySelector('span:last-of-type');
  if (!(pill instanceof HTMLElement) || !(words instanceof HTMLElement)) throw new Error('No pill');
  return { pill, words };
}

/** Narrows the pills till the first is just wide enough for its words, as they're laid out now. */
async function fitFirst() {
  await document.fonts.ready;
  const { pill, words } = first();
  const px = (value: string) => Number.parseFloat(value);
  const box = getComputedStyle(pill);
  const number = pill.querySelector('span');
  const around =
    px(box.borderLeftWidth) +
    px(box.paddingLeft) +
    (number?.getBoundingClientRect().width ?? 0) +
    px(box.columnGap) +
    px(getComputedStyle(words).marginRight) +
    px(box.paddingRight) +
    px(box.borderRightWidth);
  const width = Math.ceil(around + words.getBoundingClientRect().width) + 8;
  // Two to a row, or one in a narrow window.
  const grid = getComputedStyle(pill.parentElement ?? pill);
  const columns = grid.gridTemplateColumns.split(' ').length;
  if (host !== undefined) {
    host.style.width = `${String(width * columns + px(grid.columnGap) * (columns - 1))}px`;
  }
  if (Math.round(pill.getBoundingClientRect().width) !== width) throw new Error('Not narrowed');
}

/** How the first pill stands: its height, and its words' lines by their height. */
function shape() {
  const { pill, words } = first();
  return { pill: pill.getBoundingClientRect().height, words: words.getBoundingClientRect().height };
}

describe('pill answers, picked or ticked', () => {
  it('keep a picked answer’s words where they were', async () => {
    const pills = (picked?: string) =>
      createElement(Pills, { choices: CHOICES, labelledBy: 'q', picked, onPick: () => undefined });
    show(pills());
    await fitFirst();
    const before = shape();

    show(pills('hispanic'));

    expect(first().pill.querySelector('svg')).not.toBeNull();
    expect(shape()).toEqual(before);
  });

  it('keep a ticked answer’s words where they were', async () => {
    const pills = (ticked: string[]) =>
      createElement(TickPills, {
        choices: CHOICES,
        labelledBy: 'q',
        ticked,
        onToggle: () => undefined,
      });
    show(pills([]));
    await fitFirst();
    const before = shape();

    show(pills(['hispanic']));

    expect(first().pill.querySelector('svg')).not.toBeNull();
    expect(shape()).toEqual(before);
  });
});
