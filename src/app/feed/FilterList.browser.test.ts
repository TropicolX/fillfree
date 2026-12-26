import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { FilterPill } from './FilterPill';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  host.remove();
});

/** Opens a filter of so many choices, its "any" one among them. */
async function opened(choices: number) {
  root.render(
    createElement(FilterPill, {
      name: 'Tide',
      any: 'Any tide',
      options: Array.from({ length: choices - 1 }, (_, at) => ({
        id: String(at),
        label: `Tide ${String(at + 1)}`,
      })),
      note: 'As each quay says.',
      value: undefined,
      onChange: () => undefined,
    }),
  );
  await userEvent.click(page.getByRole('button', { name: /Tide/ }));
  const list = page.getByRole('listbox');
  await expect.element(list).toBeVisible();
  await expect.poll(() => list.getByRole('option').elements()).toHaveLength(choices);
  return list;
}

it('says its choice whole on its pill, and no wider than the row it’s on', async () => {
  const label = 'Remote from the Netherlands';
  const draw = () => {
    root.render(
      createElement(FilterPill, {
        name: 'Way of working',
        any: 'Any way of working',
        options: [{ id: 'NL', label }],
        value: 'NL',
        onChange: () => undefined,
      }),
    );
  };
  draw();
  const words = page.getByText(label, { exact: true }).first();
  await expect.element(words).toBeVisible();
  const { scrollWidth, clientWidth } = words.element();
  expect(scrollWidth).toBe(clientWidth);
  host.style.width = '160px';
  expect(page.getByRole('button').element().getBoundingClientRect().width).toBe(160);
});

describe('a filter’s list', () => {
  it('shows every choice of ten, with none under its edge', async () => {
    const list = await opened(10);
    const { scrollHeight, clientHeight } = list.element();
    expect(scrollHeight).toBe(clientHeight);
  });

  it('cuts a choice in half where there are more, so it’s seen there are, over its note', async () => {
    const list = await opened(14);
    const edge = list.element().getBoundingClientRect().bottom;
    const cut = list.getByRole('option', { name: 'Tide 10' }).element().getBoundingClientRect();
    expect((edge - cut.top) / cut.height).toBeCloseTo(0.5, 1);
    await expect.element(page.getByText('As each quay says.')).toBeInViewport();
  });
});
