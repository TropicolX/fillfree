import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { EmptyState } from './States';

/*
 * An empty state's brand card (DESIGN.md section 6) on the panel: cobalt on white in light; in
 * dark its near-black ground is close to the panel's navy, so its cobalt edge stands it off.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** The card on the panel's ground, in the theme given. */
async function show(theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  host.style.width = '288px';
  host.style.background = 'var(--panel)';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(EmptyState, {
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

/** WCAG's contrast between two computed colours, `rgb(r, g, b)`. */
function contrast(one: string, other: string) {
  const luminance = (colour: string) => {
    const [red = 0, green = 0, blue = 0] = (colour.match(/[\d.]+/gu) ?? []).map((value) => {
      const channel = Number(value) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [high = 0, low = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

describe('an empty state’s brand card', () => {
  it('stands off the panel in dark by a cobalt edge, keeping its near-black ground', async () => {
    const { host, card } = await show('dark');
    const style = getComputedStyle(card);
    const panel = getComputedStyle(host).backgroundColor;
    // Its ground is near-black, about 1.1:1 on the panel's navy, as it was.
    expect(style.backgroundColor).toBe('rgb(14, 15, 26)');
    expect(contrast(style.backgroundColor, panel)).toBeLessThan(1.2);
    // The edge runs all round it, in the brand's cobalt.
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(style.getPropertyValue(`border-${side}-style`)).toBe('solid');
      expect(style.getPropertyValue(`border-${side}-width`)).toBe('1px');
      expect(style.getPropertyValue(`border-${side}-color`)).toBe('rgb(43, 59, 255)');
    }
    expect(contrast(style.borderTopColor, panel)).toBeGreaterThan(2.5);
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
