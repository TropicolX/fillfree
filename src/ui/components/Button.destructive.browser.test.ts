import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';

/*
 * A press that deletes what can't come back, after asking (DESIGN.md section 6, "Buttons"): a
 * secondary one's words and edge in the destructive red, a primary one's fill, in either theme.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  delete document.documentElement.dataset['theme'];
});

/** A plain secondary button, and a destructive secondary and primary, on the panel. */
function show(theme: 'light' | 'dark') {
  root?.unmount();
  document.body.replaceChildren();
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  else delete document.documentElement.dataset['theme'];
  const host = document.createElement('div');
  host.style.background = 'var(--panel)';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render([
      createElement(Button, { key: 'plain', variant: 'secondary', children: 'Download a backup' }),
      createElement(Button, {
        key: 'row',
        variant: 'secondary',
        destructive: true,
        children: 'Delete all my data',
      }),
      createElement(Button, {
        key: 'yes',
        variant: 'primary',
        destructive: true,
        children: 'Delete everything',
      }),
    ]);
  });
  const [plain, secondary, primary] = Array.from(document.querySelectorAll('button'), (button) =>
    getComputedStyle(button),
  );
  if (plain === undefined || secondary === undefined || primary === undefined) {
    throw new Error('Three buttons were drawn.');
  }
  return { plain, secondary, primary };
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

describe('a button that deletes for good', () => {
  it('is marked by its words and edge as a secondary, and by its fill as the yes, in either theme', () => {
    for (const theme of ['light', 'dark'] as const) {
      const { plain, secondary, primary } = show(theme);
      expect(secondary.color, theme).toBe(token('--destructive'));
      expect(secondary.borderTopColor, theme).toBe(token('--destructive'));
      // Otherwise the secondary pill it is: its fill, edge width and height.
      expect(secondary.backgroundColor, theme).toBe(plain.backgroundColor);
      expect(secondary.borderTopWidth, theme).toBe(plain.borderTopWidth);
      expect(secondary.height, theme).toBe(plain.height);
      expect(primary.backgroundColor, theme).toBe(token('--destructive'));
      expect(primary.color, theme).toBe(token('--on-destructive'));
      expect(plain.color, theme).toBe(token('--panel-text'));
    }
  });
});
