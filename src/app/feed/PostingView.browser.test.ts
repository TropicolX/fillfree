import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { PostingPart } from '../../boards/description';
import { PostingView } from './PostingView';

/* A job's posting on its detail, from made-up parts. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(parts: readonly PostingPart[]) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(PostingView, { parts }));
  });
}

describe('a job’s posting', () => {
  it('shows each heading once where its part starts, a list’s items as a list, the rest as lines', async () => {
    show([
      { headings: [], lines: ['At Harbour Ferries, we run the night crossings.'] },
      { headings: ['About us'], lines: ['Twelve islands, one crew.'] },
      {
        headings: ['About us', 'What we offer'],
        lines: ['Most of all:', 'A four-day week at sea', 'Your own cabin', 'And more.'],
        items: [1, 2],
      },
      { headings: ['About us', 'Life on board'], lines: ['Quiet nights.'] },
      { headings: ['What you bring'], lines: ['Tidal modelling', 'Route planning'], items: [0, 1] },
    ]);

    await expect
      .element(page.getByRole('heading', { level: 3 }).first())
      .toHaveTextContent('About us');
    expect(
      [...document.querySelectorAll('h3, h4')].map((heading) => [
        heading.tagName,
        heading.textContent,
      ]),
    ).toEqual([
      ['H3', 'About us'],
      ['H4', 'What we offer'],
      ['H4', 'Life on board'],
      ['H3', 'What you bring'],
    ]);
    const lists = page.getByRole('list');
    expect(lists.elements()).toHaveLength(2);
    await expect.element(lists.first()).toHaveTextContent('A four-day week at seaYour own cabin');
    expect(lists.nth(1).getByRole('listitem').elements()).toHaveLength(2);
    // The lines around a list stay lines, in their order.
    expect(
      [...document.querySelectorAll('h4 ~ p, h4 ~ ul')]
        .slice(0, 3)
        .map((each) => [each.tagName, each.textContent]),
    ).toEqual([
      ['P', 'Most of all:'],
      ['UL', 'A four-day week at seaYour own cabin'],
      ['P', 'And more.'],
    ]);
  });
});
