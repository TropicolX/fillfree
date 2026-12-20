import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import './tokens.css';
import './base.css';
import { Button } from './components/Button';

/* A link's focus (DESIGN 6, "Button states"): its words highlighted, never a ring round them. */

let root: Root | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  host?.remove();
  host = undefined;
  delete document.documentElement.dataset['theme'];
});

const HIGHLIGHTER = 'rgb(255, 228, 92)';
const INK = 'rgb(14, 15, 26)';
const NONE = 'rgba(0, 0, 0, 0)';

/** A line of text with a link in it, a link button, a link that's a box round its words, a row. */
function draw(theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  host = document.createElement('div');
  // A module's own colour for its link, at rest and under the pointer, as a class gives it.
  const own = document.createElement('style');
  own.textContent =
    '.text-link { color: var(--accent); } .text-link:hover { color: var(--panel-text); }';
  host.append(own);
  host.style.width = '400px';
  host.style.font = '400 13px / 1.5 sans-serif';
  document.body.append(host);
  const made = createRoot(host);
  root = made;
  flushSync(() => {
    made.render(
      createElement(
        Fragment,
        null,
        createElement(
          'p',
          { id: 'line' },
          'Counts are added up at ',
          createElement(
            'a',
            { href: 'https://totals.example.test', className: 'text-link' },
            'totals.example.test',
          ),
          ', where anyone can see them.',
        ),
        createElement(Button, { variant: 'link', children: 'Show all 12' }),
        createElement(
          'a',
          { href: '#back', style: { display: 'inline-flex', minHeight: '44px' } },
          createElement('svg', { 'aria-hidden': true, width: 16, height: 16 }),
          createElement('span', { 'data-words': '' }, 'Back to the list'),
        ),
        createElement(
          'a',
          { href: '#row', 'data-own-focus': '', style: { display: 'flex', minHeight: '44px' } },
          'A row',
        ),
      ),
    );
  });
}

/** Tabs until `target` has the focus, as a keyboard's, so it shows. */
async function tabTo(target: Element) {
  for (let presses = 0; presses < 8 && document.activeElement !== target; presses++) {
    await userEvent.tab();
  }
  expect(document.activeElement).toBe(target);
}

/** The one element `selector` finds in the page drawn, or the test stops there. */
function one(selector: string, within: ParentNode = document): HTMLElement {
  const found = within.querySelector(selector);
  if (!(found instanceof HTMLElement)) throw new Error(`nothing at ${selector}`);
  return found;
}

/** How it's drawn: its fill, its ink, its underline and its ring's colour. */
function look(element: Element) {
  const style = getComputedStyle(element);
  return {
    fill: style.backgroundColor,
    ink: style.color,
    underline: style.textDecorationLine,
    ring: style.outlineColor,
  };
}

/** Where a character of a text node is drawn, across. */
function across(text: Node, at: number) {
  const range = document.createRange();
  range.setStart(text, at);
  range.setEnd(text, at + 1);
  const { left, right } = range.getBoundingClientRect();
  return { left, right };
}

describe('a link with the focus', () => {
  it.each(['light', 'dark'] as const)(
    'in a line of text is highlighted inside its own box, covers nothing beside it and moves nothing, in %s',
    async (theme) => {
      draw(theme);
      const line = one('#line');
      const link = one('a', line);
      const [space, comma] = [link.previousSibling, link.nextSibling];
      if (space === null || comma === null) throw new Error('no words beside the link');
      const before = { line: line.getBoundingClientRect(), link: link.getBoundingClientRect() };

      await tabTo(link);

      expect(look(link)).toEqual({ fill: HIGHLIGHTER, ink: INK, underline: 'none', ring: NONE });
      const fill = link.getBoundingClientRect();
      // The space before it and the comma after it are outside the fill, and its shadows draw the
      // room above it and the ink bar under it, so nothing is laid out again. Edges are compared
      // to a hundredth of a pixel, as Firefox gives a box and a range ending at the same place a
      // few millionths apart.
      const spaceEnds = across(space, (space.textContent ?? '').length - 1).right;
      expect(fill.left).toBeGreaterThan(spaceEnds - 0.01);
      expect(fill.right).toBeLessThan(across(comma, 0).left + 0.01);
      expect(getComputedStyle(link).boxShadow).toContain(INK);
      expect(fill.toJSON()).toEqual(before.link.toJSON());
      expect(line.getBoundingClientRect().toJSON()).toEqual(before.line.toJSON());
    },
  );

  it.each(['light', 'dark'] as const)(
    'that is a button or a box round its words is highlighted on its words only, in %s',
    async (theme) => {
      draw(theme);
      const button = one('button');
      const back = one('a[href="#back"]');

      await tabTo(button);
      expect(look(button)).toMatchObject({ fill: NONE, underline: 'none', ring: NONE });
      expect(look(one('[data-words]', button))).toMatchObject({
        fill: HIGHLIGHTER,
        ink: INK,
      });

      await tabTo(back);
      expect(look(back)).toMatchObject({ fill: NONE, underline: 'none', ring: NONE });
      expect(look(one('[data-words]', back))).toMatchObject({
        fill: HIGHLIGHTER,
        ink: INK,
      });
    },
  );

  it('that draws its own focus, as a row, keeps its ring and no highlighter', async () => {
    draw('light');
    const row = one('a[href="#row"]');

    await tabTo(row);

    expect(look(row).fill).toBe(NONE);
    expect(look(row).ring).not.toBe(NONE);
  });
});
