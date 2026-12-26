import { createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { FilterPicks } from './FilterPill';

const TIDES = [
  { id: 'spring', label: 'Spring tide' },
  { id: 'neap', label: 'Neap tide, or slack', short: 'Neap' },
  { id: 'ebb', label: 'Ebb' },
] as const;
type Tide = (typeof TIDES)[number]['id'];

let host: HTMLDivElement;
let root: Root;
const kept = vi.fn<(values: readonly Tide[] | undefined) => void>();

function Tides({ first }: { first?: readonly Tide[] | undefined }) {
  const [values, setValues] = useState(first);
  return createElement(FilterPicks<Tide>, {
    name: 'Tide',
    any: 'Any tide',
    many: 'tides',
    options: TIDES,
    values,
    onChange: (next) => {
      kept(next);
      setValues(next);
    },
  });
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  kept.mockClear();
});
afterEach(() => {
  root.unmount();
  host.remove();
});

const pill = () => page.getByRole('button');
const option = (name: string) => page.getByRole('option', { name });
const ticked = () =>
  page
    .getByRole('option', { selected: true })
    .elements()
    .map(({ textContent }) => textContent);

describe('a filter that takes several', () => {
  it('stays open as each is ticked, and says one by name, two as a pair, and more by how many', async () => {
    root.render(createElement(Tides));
    await userEvent.click(pill());
    await expect.poll(ticked).toEqual(['Any tide']);

    await userEvent.click(option('Neap tide, or slack'));
    await expect.poll(ticked).toEqual(['Neap tide, or slack']);
    expect(kept).toHaveBeenLastCalledWith(['neap']);
    await userEvent.click(option('Spring tide'));
    await expect.poll(ticked).toEqual(['Spring tide', 'Neap tide, or slack']);
    // In the list's order, not the order they were ticked in.
    expect(kept).toHaveBeenLastCalledWith(['spring', 'neap']);
    await userEvent.keyboard('{Escape}');
    await expect.element(pill()).toHaveTextContent('Spring tide and neap');

    await userEvent.click(pill());
    await userEvent.click(option('Ebb'));
    await userEvent.keyboard('{Escape}');
    await expect.element(pill()).toHaveTextContent('3 tides');
  });

  it('is back to any as the last is unticked, or as “any” is pressed, which can’t be unticked', async () => {
    root.render(createElement(Tides, { first: ['neap', 'ebb'] }));
    await expect.element(pill()).toHaveTextContent('Neap and ebb');
    await userEvent.click(pill());
    await userEvent.click(option('Any tide'));
    await expect.poll(ticked).toEqual(['Any tide']);
    expect(kept).toHaveBeenLastCalledWith(undefined);
    await userEvent.click(option('Any tide'));
    await expect.poll(ticked).toEqual(['Any tide']);

    await userEvent.click(option('Ebb'));
    await expect.poll(ticked).toEqual(['Ebb']);
    await userEvent.click(option('Ebb'));
    await expect.poll(ticked).toEqual(['Any tide']);
    expect(kept).toHaveBeenLastCalledWith(undefined);
    await userEvent.keyboard('{Escape}');
    await expect.element(pill()).toHaveTextContent('Tide');
  });

  it('is as wide with its longest choice ticked as before', async () => {
    root.render(createElement(Tides));
    await userEvent.click(pill());
    await expect.element(option('Neap tide, or slack')).toBeVisible();
    const width = () => page.getByRole('listbox').element().getBoundingClientRect().width;
    const before = width();
    await userEvent.click(option('Neap tide, or slack'));
    await expect.poll(ticked).toEqual(['Neap tide, or slack']);
    expect(width()).toBeCloseTo(before, 1);
  });

  it('is ticked from the keyboard too, and gives the focus back to its pill', async () => {
    root.render(createElement(Tides));
    await expect.element(pill()).toBeVisible();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect.poll(ticked).toEqual(['Any tide']);
    await userEvent.keyboard('{ArrowDown}{Enter}{ArrowDown}{ArrowDown}{Enter}');
    await expect.poll(ticked).toEqual(['Spring tide', 'Ebb']);
    await userEvent.keyboard('{Escape}');
    await expect.element(pill()).toHaveFocus();
    await expect.element(pill()).toHaveTextContent('Spring tide and ebb');
  });
});
