import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';

/*
 * A pill in a panel's 64px header (DESIGN.md section 6, "Panel header"): drawn 36px tall, so it
 * keeps the header's inset, and pressed anywhere in the 44px every target has.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(variant: 'secondary' | 'stop') {
  const host = document.createElement('div');
  host.style.padding = '40px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Button, { variant, compact: true, children: 'Stop' }));
  });
  const button = host.querySelector('button');
  if (button === null) throw new Error('no button');
  return button;
}

it.each(['secondary', 'stop'] as const)(
  'draws a %s pill 36px tall in a header, its target still 44px',
  (variant) => {
    const button = show(variant);
    const drawn = button.getBoundingClientRect();
    expect(drawn.height).toBe(36);
    // 3px above and below what's drawn is still the button, its target reaching 4px past it; 6px
    // out isn't.
    const middle = drawn.left + drawn.width / 2;
    for (const y of [drawn.top - 3, drawn.bottom + 3]) {
      expect(button.contains(document.elementFromPoint(middle, y))).toBe(true);
    }
    for (const y of [drawn.top - 6, drawn.bottom + 6]) {
      expect(button.contains(document.elementFromPoint(middle, y))).toBe(false);
    }
  },
);
