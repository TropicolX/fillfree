import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';

/*
 * An unavailable button (DESIGN.md section 6, "Button states"): in light, its own look faded, so a
 * card's "Fill it in" reads as itself not ready yet; in dark, where a faded yellow turns khaki, the
 * colours of a step not reached yet.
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
  it('keeps its own look in light, faded', () => {
    const { primary, secondary } = show('light');
    expect(primary.backgroundColor).toBe(token('--primary'));
    expect(primary.color).toBe(token('--on-primary'));
    expect(primary.opacity).toBe('0.4');
    expect(secondary.backgroundColor).toBe(token('--panel'));
    expect(secondary.borderTopColor).toBe(token('--control-border'));
    expect(secondary.color).toBe(token('--panel-text'));
    expect(secondary.opacity).toBe('0.4');
  });

  it('in light, of every kind with a fill, is that kind’s own look, faded', () => {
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
  });

  it('takes the colours of a step not reached yet in dark, unfaded, as a faded yellow turns khaki', () => {
    const { primary, secondary } = show('dark');
    for (const button of [primary, secondary]) {
      expect(button.backgroundColor).toBe(token('--upcoming-segment'));
      expect(button.color).toBe(token('--panel-muted'));
      expect(button.opacity).toBe('1');
    }
    expect(secondary.borderTopColor).toBe('rgba(0, 0, 0, 0)');
  });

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
