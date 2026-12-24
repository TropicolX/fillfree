import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { PostingPart } from '../../boards/description';
import type { Mark } from '../../jobs/fit/marks';
import { withMotion } from '../../ui/browser-test-motion';
import { PostingView } from './PostingView';

/* A job's posting on its detail, from made-up parts. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(parts: readonly PostingPart[], marks?: readonly Mark[]) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(PostingView, { parts, ...(marks && { marks }) }));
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

  const BRINGS: PostingPart[] = [
    { headings: ['About the job'], lines: ['Plan each crossing with the crews.'] },
    {
      headings: ['What you bring'],
      lines: ['5 years at sea', 'Route planning for crews', 'A calm head'],
      items: [0, 1, 2],
    },
  ];
  const MARKS: Mark[] = [
    { part: 1, at: 0, from: 0, to: 7, has: true },
    { part: 1, at: 1, from: 0, to: 14, has: true },
    { part: 1, at: 1, from: 19, to: 24, has: false },
  ];
  const marks = () => [...document.querySelectorAll('mark')];

  it('marks what its fit names where it says it, its words as they were', async () => {
    show(BRINGS, MARKS);
    await expect
      .element(page.getByRole('listitem').nth(1))
      .toHaveTextContent('Route planning for crews');
    expect(marks().map((mark) => mark.textContent)).toEqual(['5 years', 'Route planning', 'crews']);
    const [years, , crews] = marks().map((mark) => getComputedStyle(mark));
    const root = getComputedStyle(document.documentElement);
    const drawn = (token: string) => {
      const swatch = document.createElement('i');
      swatch.style.color = root.getPropertyValue(token);
      document.body.append(swatch);
      return getComputedStyle(swatch).color;
    };
    expect(years?.backgroundColor).toBe(drawn('--highlighter'));
    expect(years?.color).toBe(drawn('--on-highlighter'));
    expect(crews?.backgroundColor).toBe(drawn('--canvas'));
  });

  it('draws what they have one after another, and what they lack at once', async () => {
    await withMotion();
    show(BRINGS, MARKS);
    const delays = marks().map((mark) =>
      mark.getAnimations().map((animation) => animation.effect?.getTiming().delay),
    );
    expect(delays).toEqual([[100], [200], []]);
    await expect.poll(() => marks().flatMap((mark) => mark.getAnimations())).toEqual([]);
  });

  it('marks them at once with reduced motion', () => {
    show(BRINGS, MARKS);
    expect(marks().flatMap((mark) => mark.getAnimations())).toEqual([]);
  });
});
