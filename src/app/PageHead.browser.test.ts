import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/fonts.css';
import '../ui/tokens.css';
import '../ui/base.css';
import { lineOf, wordsIn } from '../ui/browser-test-baseline';
import { Highlighter } from '../ui/components/Brand';
import { Button } from '../ui/components/Button';
import styles from './page-head.module.css';
import { HeadWays, PageHead } from './PageHead';

/* A working page's head: the full head and the band, and its ways to start as the head draws them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

describe('a head’s ways to start', () => {
  it('sets “or” on the baseline of the link it leads into, in its own smaller type', async () => {
    const host = document.createElement('div');
    host.dataset['surface'] = 'brand';
    host.style.width = '800px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(HeadWays, {
          main: createElement(Button, { variant: 'cta', children: 'Add an application' }),
          others: createElement(Button, { variant: 'link', children: 'Import a CSV' }),
        }),
      );
    });
    const link = page.getByRole('button', { name: 'Import a CSV' });
    await expect.element(link).toBeVisible();

    const or = lineOf(wordsIn(host, 'or'));
    const way = lineOf(wordsIn(link.element(), 'Import a CSV'));
    expect(or.size).toBeLessThan(way.size);
    expect(or.baseline).toBeCloseTo(way.baseline, 1);
  });
});

/** A head `wide` pixels across, a band or the full head, with a line, a sentence and two ways. */
function head(band: boolean, wide: number) {
  const host = document.createElement('div');
  host.style.width = `${String(wide)}px`;
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(PageHead, {
        title: 'Applications',
        line: createElement(
          'span',
          null,
          createElement(Highlighter, { size: 'step', children: '2' }),
          ' in play.',
        ),
        sentence: 'Sent and still open, from Applied to Offer.',
        picture: createElement('span', null, 'A picture'),
        band,
        children: createElement(HeadWays, {
          main: createElement(Button, { variant: 'cta', children: 'Add an application' }),
          others: createElement(Button, { variant: 'link', children: 'Import a CSV' }),
        }),
      }),
    );
  });
  const part = (name: string) => {
    const found = host.querySelector(`.${styles[name] ?? ''}`);
    if (found === null) throw new Error(`No ${name}.`);
    return found;
  };
  return {
    head: part('head'),
    line: part('line'),
    says: part('says').getBoundingClientRect(),
    ways: part('action').getBoundingClientRect(),
  };
}

const middle = (box: DOMRect) => box.top + box.height / 2;

describe('a head as a band', () => {
  it('sets its line at 40px, with its ways at its end, centred on its words, and no picture', async () => {
    const band = head(true, 1024);
    await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

    expect(getComputedStyle(band.line).fontSize).toBe('40px');
    expect(getComputedStyle(band.head).paddingBlockStart).toBe('28px');
    // The word on the highlighter, in the proportions it has at the line's size.
    const lit = band.line.querySelector('[data-size]');
    if (lit === null) throw new Error('No highlighter.');
    expect(getComputedStyle(lit).paddingInlineStart).toBe('6px');
    expect(band.ways.left).toBeGreaterThan(band.says.right);
    expect(middle(band.ways)).toBeCloseTo(middle(band.says), 0);
    expect(band.head.textContent).not.toContain('A picture');
  });

  it('puts its ways under its words, together, where the two don’t fit side by side', async () => {
    const band = head(true, 600);
    await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

    // Still the band, its words not squeezed beside its ways.
    expect(getComputedStyle(band.line).fontSize).toBe('40px');
    expect(band.ways.top).toBeGreaterThanOrEqual(band.says.bottom);
    const pill = page.getByRole('button', { name: 'Add an application' }).element();
    const link = page.getByRole('button', { name: 'Import a CSV' }).element();
    expect(link.getBoundingClientRect().top).toBeLessThan(pill.getBoundingClientRect().bottom);
  });

  it('is the full head otherwise: the line at 64px, the ways under the words, and the picture', async () => {
    // The line's size follows the window under 460px (DESIGN 5), so the window is the dashboard's
    // narrowest, as the head is; it goes back to how the tests after this one expect it.
    await page.viewport(1024, 900);
    try {
      const full = head(false, 1024);
      await expect.element(page.getByRole('button', { name: 'Import a CSV' })).toBeVisible();

      expect(getComputedStyle(full.line).fontSize).toBe('64px');
      expect(getComputedStyle(full.head).paddingBlockStart).toBe('40px');
      expect(full.ways.top).toBeGreaterThan(full.says.bottom);
      expect(full.head.textContent).toContain('A picture');
    } finally {
      await page.viewport(414, 896);
    }
  });
});
