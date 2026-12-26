import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { FilterPill } from '../../app/feed/FilterPill';
import { ComboBox } from './ComboBox';
import { Select } from './Select';

/*
 * A floating list opens where there's room for it (DESIGN.md section 6, "Selects"): over its field
 * near the window's foot, every option in reach, at most seven and a half of them tall before it
 * scrolls.
 */

let root: Root | undefined;

beforeEach(async () => {
  await page.viewport(414, 640);
  return () => page.viewport(414, 896);
});

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** Shows a field with so much room over it in the window. */
function show(over: number, element: ReactElement) {
  const host = document.createElement('div');
  host.style.minHeight = '640px';
  host.style.boxSizing = 'border-box';
  host.style.padding = `${String(over)}px 24px 0`;
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(element);
  });
}

const PORTS = ['Brightwater', 'Harbourline', 'Northwind'].map((label) => ({ id: label, label }));
const MANY = Array.from({ length: 20 }, (_, at) => {
  const label = `Port ${String(at + 1)}`;
  return { id: label, label };
});

const box = (element: Element) => element.getBoundingClientRect();
const listbox = () => page.getByRole('listbox');
const options = () => page.getByRole('option').elements();

/** Every option shown whole, over the field or under it, in the window. */
async function expectWhole(field: Element, where: 'over' | 'under') {
  await expect.element(listbox()).toBeVisible();
  const floating = listbox().element().closest('[data-trigger]');
  if (floating === null) throw new Error('No popover.');
  await expect.poll(() => box(floating).height).toBeGreaterThan(100);
  const { top, bottom } = box(floating);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThanOrEqual(640);
  if (where === 'over') expect(bottom).toBeLessThanOrEqual(box(field).top);
  else expect(top).toBeGreaterThanOrEqual(box(field).bottom);
  for (const option of options()) {
    expect(box(option).top, option.textContent).toBeGreaterThanOrEqual(top);
    expect(box(option).bottom, option.textContent).toBeLessThanOrEqual(bottom);
  }
}

describe('a floating list', () => {
  const pressed = () => page.getByRole('button', { name: /Port/ });

  it('opens under its field where it fits', async () => {
    show(80, createElement(Select, { label: 'Port', options: PORTS }));
    await pressed().click();
    await expectWhole(pressed().element(), 'under');
  });

  it('opens over a field at the window’s foot, pressed or open as it comes', async () => {
    show(520, createElement(Select, { label: 'Port', options: PORTS }));
    await pressed().click();
    await expectWhole(pressed().element(), 'over');
    root?.unmount();
    document.body.replaceChildren();

    show(520, createElement(Select, { label: 'Port', options: PORTS, defaultOpen: true }));
    await expectWhole(pressed().element(), 'over');
  });

  it('opens over a filter at the window’s foot', async () => {
    show(
      560,
      createElement(FilterPill, {
        name: 'Port',
        any: 'Any port',
        options: PORTS,
        value: undefined,
        onChange: () => undefined,
      }),
    );
    await pressed().click();
    await expectWhole(pressed().element(), 'over');
  });

  it('goes over its field as what’s typed finds more than fits under it', async () => {
    show(480, createElement(ComboBox, { label: 'Port', options: PORTS }));
    const field = page.getByRole('combobox', { name: 'Port' });
    await field.click();
    await userEvent.keyboard('brig');
    await expect.poll(() => options()).toHaveLength(1);
    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}r');
    await expect.poll(() => options()).toHaveLength(3);
    await expectWhole(field.element(), 'over');
  });

  it('cuts its eighth option in half, or is as tall as there’s room, the list alone scrolling, to its last', async () => {
    const floating = () => listbox().element().closest('[data-trigger]') ?? document.body;
    const toItsLast = async () => {
      expect(floating().scrollHeight).toBe(floating().clientHeight);
      const list = listbox().element();
      expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
      await userEvent.keyboard('{End}');
      const last = page.getByRole('option', { name: 'Port 20' });
      await expect.element(last).toHaveFocus();
      // Firefox can say it has the focus a moment before the list has scrolled to it.
      const under = () => box(last.element()).bottom - box(floating()).bottom;
      await expect.poll(under).toBeLessThanOrEqual(0);
      await userEvent.keyboard('{Escape}');
      root?.unmount();
      document.body.replaceChildren();
    };
    show(20, createElement(Select, { label: 'Port', options: MANY }));
    await pressed().click();
    // Half an option at its edge says there are more.
    const shownOf = (name: string) => {
      const option = box(page.getByRole('option', { name, exact: true }).element());
      return (box(listbox().element()).bottom - option.top) / option.height;
    };
    await expect.poll(() => shownOf('Port 8')).toBeCloseTo(0.5, 1);
    await toItsLast();

    await page.viewport(414, 400);
    const pill = { any: 'Any port', options: MANY, value: undefined, onChange: () => undefined };
    for (const field of [
      createElement(Select, { label: 'Port', options: MANY }),
      createElement(FilterPill, { name: 'Port', ...pill }),
    ]) {
      show(180, field);
      await pressed().click();
      await expect.poll(() => box(floating()).height).toBeGreaterThan(100);
      expect(box(floating()).top).toBeGreaterThanOrEqual(0);
      expect(box(floating()).bottom).toBeLessThanOrEqual(400);
      await toItsLast();
    }
  });
});
