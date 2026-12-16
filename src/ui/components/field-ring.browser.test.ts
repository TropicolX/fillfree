import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ComboBox } from './ComboBox';
import { DateField } from './DateField';
import { Field } from './Field';
import { Select } from './Select';
import field from './field.module.css';
import tap from './tap-card.module.css';

/*
 * A box to type in takes its focus ring in its border's place (DESIGN.md section 6): one edge, where
 * a ring 2px out from the border read as two. A button keeps its ring outside, and so does a box
 * that would lose an edge under it: an invalid one's red border, or one on the brand ground, where
 * the yellow ring can't be seen against the box's white.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const OPTIONS = [
  { id: 'harbour', label: 'Harbour Ferries' },
  { id: 'northwind', label: 'Northwind Freight' },
];

const ERROR = 'Say which company it’s with.';

function show(...children: ReactNode[]) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        'div',
        null,
        ...children,
        createElement('button', { type: 'button', key: 'save' }, 'Save'),
      ),
    );
  });
}

interface Ring {
  offset: number;
  /** The border's width as drawn. */
  drawn: number;
  /** The border's colour as it has focus. */
  edge: string;
}

/**
 * Tabs to "Save", each box measured at its first stop (a date field has a stop for each part, and
 * in Chromium a last one on its calendar button, which draws its own ring). The rings in the order
 * they're reached, "Save" last.
 */
async function ringsToSave(): Promise<Ring[]> {
  const rings = new Map<HTMLElement, Ring>();
  let focused: Element | null = null;
  for (let press = 0; !(focused instanceof HTMLButtonElement) || focused.textContent !== 'Save';) {
    press += 1;
    expect(press).toBeLessThan(20);
    await userEvent.tab();
    focused = document.activeElement;
    if (!(focused instanceof HTMLElement)) throw new Error('nothing has focus');
    // The ring is on the field's box: the select's trigger, the combo box's box round its input.
    const box = focused.closest<HTMLElement>(`.${CSS.escape(field['input'] ?? '')}`) ?? focused;
    if (rings.has(box)) continue;
    const style = getComputedStyle(box);
    const name = `${focused.tagName} ${focused.getAttribute('aria-label') ?? focused.id}`;
    // React Aria marks its own fields focused a render after the key.
    await expect.poll(() => style.outlineStyle, { message: name }).toBe('solid');
    expect(style.outlineWidth, name).toBe('2px');
    rings.set(box, {
      offset: parseFloat(style.outlineOffset),
      drawn: parseFloat(style.borderTopWidth),
      edge: style.borderTopColor,
    });
  }
  return [...rings.values()];
}

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

it('draws a box’s ring over its border, every kind of box, and a button’s outside it', async () => {
  show(
    createElement(Field, { label: 'Job title', key: 'title' }),
    createElement(Field, { label: 'Notes', multiline: true, key: 'notes' }),
    createElement(Select, { label: 'Company', options: OPTIONS, key: 'company' }),
    createElement(ComboBox, { label: 'Company it’s with', options: OPTIONS, key: 'with' }),
    createElement(DateField, {
      label: 'Day you applied',
      value: '',
      onChange: () => undefined,
      key: 'day',
    }),
    // A raw text area, as the panel's cards and a letter's parts are.
    createElement('textarea', { className: tap['box'], 'aria-label': 'Your answer', key: 'raw' }),
  );
  // The border's width as the token sets it; each browser rounds what it draws to its own pixels.
  const border = parseFloat(token('--border-control'));
  expect(border).toBeGreaterThan(0);

  const rings = await ringsToSave();
  const button = rings.pop();
  expect(rings).toHaveLength(6);
  // Set back by the border's width, so the ring covers it: no gap, no second edge.
  for (const { offset, drawn } of rings) {
    expect(drawn).toBeGreaterThan(0);
    expect(-offset).toBeGreaterThanOrEqual(drawn);
    expect(-offset).toBeLessThanOrEqual(border);
  }
  expect(button?.offset).toBe(2);
});

it('keeps the ring outside an invalid box, and on the brand ground', async () => {
  show(
    createElement(Field, { label: 'Job title', error: ERROR, key: 'title' }),
    createElement(ComboBox, {
      label: 'Company it’s with',
      options: OPTIONS,
      error: ERROR,
      key: 'with',
    }),
    createElement(DateField, {
      label: 'Day you applied',
      value: '',
      onChange: () => undefined,
      error: ERROR,
      key: 'day',
    }),
    createElement(
      'div',
      { 'data-surface': 'brand', key: 'brand' },
      createElement(Field, { label: 'Search jobs', key: 'search' }),
    ),
  );
  // The error's colour as the browser gives it back, to compare with what's drawn.
  const probe = document.createElement('span');
  probe.style.color = token('--error-text');
  document.body.append(probe);
  const red = getComputedStyle(probe).color;

  const rings = await ringsToSave();
  rings.pop();
  expect(rings).toHaveLength(4);
  for (const { offset } of rings) expect(offset).toBe(2);
  // The invalid three keep their red edge in sight while they have focus.
  expect(rings.slice(0, 3).map(({ edge }) => edge)).toEqual([red, red, red]);
});
