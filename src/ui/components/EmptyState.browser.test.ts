import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { contrast } from '../browser-test-contrast';
import { BrandCard, EmptyState } from './States';

/*
 * A card of one line and one thing to do (DESIGN.md section 6), on the panel. Where nothing's here
 * yet it's a sheet of paper, white in dark too; for a large moment it's cobalt, toned for night in
 * dark, its edge its own ground in both.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** The card on the panel's ground, in the theme given. */
async function show(theme: 'light' | 'dark', Card = BrandCard) {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  host.style.width = '288px';
  host.style.background = 'var(--panel)';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(Card, {
        title: 'open a job to start.',
        children: 'Open a job posting or an application form, and fillfree reads it.',
        action: { label: 'Open your dashboard', onPress: () => undefined },
      }),
    );
  });
  const card = page.getByRole('region', { name: 'open a job to start.' });
  await expect.element(card).toBeVisible();
  return { host, card: card.element() };
}

describe('an empty state', () => {
  it('is paper in both themes: white, its words dark on it, with the page’s primary button', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const { card } = await show(theme, EmptyState);
      expect(getComputedStyle(card).backgroundColor, theme).toBe('rgb(255, 255, 255)');
      const line = page.getByRole('heading', { name: 'open a job to start.' }).element();
      expect(contrast(getComputedStyle(line).color, 'rgb(255, 255, 255)')).toBeGreaterThan(12);
      expect(getComputedStyle(card).boxShadow, theme).not.toBe('none');
      const button = page.getByRole('button', { name: 'Open your dashboard' }).element();
      const fill = getComputedStyle(button).backgroundColor;
      expect(contrast(fill, 'rgb(255, 255, 255)'), theme).toBeGreaterThan(3);
      root?.unmount();
      document.body.replaceChildren();
      delete document.documentElement.dataset['theme'];
    }
  });
});

describe('a large moment’s brand card', () => {
  it('is the night cobalt in dark, off the panel by its ground, its edge unseen', async () => {
    const { host, card } = await show('dark');
    const style = getComputedStyle(card);
    const panel = getComputedStyle(host).backgroundColor;
    // The brand's ground toned for night, not the near-black it was (about 1.1:1 on the panel).
    expect(style.backgroundColor).toBe('rgb(24, 36, 191)');
    expect(contrast(style.backgroundColor, panel)).toBeGreaterThan(1.6);
    // Its edge is its own ground all round, as in light.
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(style.getPropertyValue(`border-${side}-color`)).toBe(style.backgroundColor);
    }
  });

  it('in light, has no edge to see, and its words sit where they did', async () => {
    const { card } = await show('light');
    const style = getComputedStyle(card);
    expect(style.borderTopColor).toBe(style.backgroundColor);
    // The padding gives the hairline back: its line starts 24px in from the card's edge.
    const line = page.getByRole('heading', { name: 'open a job to start.' }).element();
    const inside = line.getBoundingClientRect().left - card.getBoundingClientRect().left;
    expect(inside).toBe(24);
  });
});
