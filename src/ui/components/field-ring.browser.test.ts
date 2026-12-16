import { createElement } from 'react';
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
 * a ring 2px out from the border read as two. A button keeps its ring outside.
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

it('draws a box’s ring over its border, every kind of box, and a button’s outside it', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        'div',
        null,
        createElement(Field, { label: 'Job title' }),
        createElement(Field, { label: 'Notes', multiline: true }),
        createElement(Select, { label: 'Company', options: OPTIONS }),
        createElement(ComboBox, { label: 'Company it’s with', options: OPTIONS }),
        createElement(DateField, {
          label: 'Day you applied',
          value: '',
          onChange: () => undefined,
        }),
        // A raw text area, as the panel's cards and a letter's parts are.
        createElement('textarea', { className: tap['box'], 'aria-label': 'Your answer' }),
        createElement('button', { type: 'button' }, 'Save'),
      ),
    );
  });

  // The border's width as the token sets it; each browser rounds what it draws to its own pixels.
  const border = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--border-control'),
  );
  expect(border).toBeGreaterThan(0);

  // Tab to "Save", each box measured at its first stop (a date field has a stop for each part, and
  // in Chromium a last one on its calendar button, which draws its own ring).
  const rings = new Map<HTMLElement, { offset: number; drawn: number }>();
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
    });
  }

  const [button, ...boxes] = [...rings.values()].reverse();
  expect(boxes).toHaveLength(6);
  // Set back by the border's width, so the ring covers it: no gap, no second edge.
  for (const { offset, drawn } of boxes) {
    expect(drawn).toBeGreaterThan(0);
    expect(-offset).toBeGreaterThanOrEqual(drawn);
    expect(-offset).toBeLessThanOrEqual(border);
  }
  expect(button?.offset).toBe(2);
});
