import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';

/*
 * An unavailable button (DESIGN.md section 6, "Button states"): its own look faded, in either
 * theme, so a card's "Fill it in" reads as itself not ready yet.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** One button of each kind, unavailable, on the panel, in the theme given. */
function show(theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  host.style.background = 'var(--panel)';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      (
        [
          ['primary', 'Fill it in'],
          ['secondary', 'Keep them'],
          ['link', 'Skip'],
        ] as const
      ).map(([variant, children]) =>
        createElement(Button, { key: variant, variant, isDisabled: true, children }),
      ),
    );
  });
  const [primary, secondary, link] = Array.from(document.querySelectorAll('button'), (button) =>
    getComputedStyle(button),
  );
  if (primary === undefined || secondary === undefined || link === undefined) {
    throw new Error('Three buttons were drawn.');
  }
  return { primary, secondary, link };
}

/** A token's colour as the page computes it. */
function token(name: string) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

describe('an unavailable button', () => {
  it('keeps its own look in either theme, faded', () => {
    for (const theme of ['light', 'dark'] as const) {
      const { primary, secondary } = show(theme);
      expect(primary.backgroundColor, theme).toBe(token('--primary'));
      expect(primary.color, theme).toBe(token('--on-primary'));
      expect(primary.opacity, theme).toBe('0.4');
      expect(secondary.backgroundColor, theme).toBe(token('--panel'));
      expect(secondary.borderTopColor, theme).toBe(token('--control-border'));
      expect(secondary.color, theme).toBe(token('--panel-text'));
      expect(secondary.opacity, theme).toBe('0.4');
      root?.unmount();
      document.body.replaceChildren();
      delete document.documentElement.dataset['theme'];
    }
  });

  it.each(['light', 'dark'] as const)(
    'in %s, of every kind with a fill, is that kind’s own look, faded',
    (theme) => {
      if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
      const kinds = ['primary', 'secondary', 'wide', 'cta', 'stop', 'answer', 'chatgpt'] as const;
      const host = document.createElement('div');
      document.body.append(host);
      const shown = createRoot(host);
      root = shown;
      flushSync(() => {
        shown.render(
          kinds.flatMap((variant) =>
            [false, true].map((isDisabled) =>
              createElement(Button, {
                key: `${variant}${String(isDisabled)}`,
                variant,
                isDisabled,
                children: variant,
              }),
            ),
          ),
        );
      });
      const drawn = Array.from(document.querySelectorAll('button'), (button) =>
        getComputedStyle(button),
      );
      kinds.forEach((kind, index) => {
        const [own, unavailable] = [drawn[2 * index], drawn[2 * index + 1]];
        for (const part of ['backgroundColor', 'color', 'borderTopStyle'] as const) {
          expect(unavailable?.[part], `${kind}’s ${part}`).toBe(own?.[part]);
        }
        // A border's colour only where one is drawn: one with none reports its words' colour.
        if (own?.borderTopStyle !== 'none') {
          expect(unavailable?.borderTopColor, `${kind}’s border`).toBe(own?.borderTopColor);
        }
        expect(unavailable?.opacity, kind).toBe('0.4');
      });
    },
  );

  it('as a link, stays quiet words in either theme: muted, unfaded, with no underline', () => {
    for (const theme of ['light', 'dark'] as const) {
      const { link } = show(theme);
      expect(link.color, theme).toBe(token('--panel-muted'));
      expect(link.opacity, theme).toBe('1');
      expect(link.textDecorationLine, theme).toBe('none');
      root?.unmount();
      document.body.replaceChildren();
      delete document.documentElement.dataset['theme'];
    }
  });
});
