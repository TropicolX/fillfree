import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { BoardIndex } from '../../job-board/places';
import { Button } from '../../ui/components/Button';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { PlacesPopover } from './PlacesPopover';

/* Every country the job board has jobs in, to find and tick. */

const JOBS = { US: 21_480, GB: 2720, DE: 1140, SE: 260, CI: 1, unsaid: 12, EU: 40 };
const INDEX: BoardIndex = {
  at: 2000,
  jobs: 27_310,
  places: Object.fromEntries(
    Object.entries(JOBS).map(([place, jobs]) => [place, { jobs, file: place }]),
  ),
};

let root: Root;
let chose: (readonly string[])[];

/** Draws the button and opens its panel, on the countries given, with some chosen. */
async function open(index: BoardIndex, chosen: readonly string[] = ['SE']) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(PlacesPopover, {
      index,
      chosen,
      onChoose: (places) => chose.push(places),
      children: createElement(Button, { variant: 'secondary', children: 'Countries' }),
    }),
  );
  await page.getByRole('button', { name: 'Countries' }).click();
}

beforeEach(async () => {
  chose = [];
  await open(INDEX);
});
afterEach(() => {
  root.unmount();
  document.body.innerHTML = '';
});

const find = () => page.getByRole('combobox', { name: 'Find a country' });
const found = () =>
  page
    .getByRole('option')
    .elements()
    .map((option) => option.textContent);

/** How far each box round the list, and the list, can scroll, by what it is. */
const scrolls = () => {
  const list = page.getByRole('listbox', { name: 'Countries' }).element();
  const room = (box: Element) => box.scrollHeight - box.clientHeight;
  let around = 0;
  for (let box = list.parentElement; box !== null; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'auto') around = Math.max(around, room(box));
  }
  return { list: room(list), around };
};

describe('the list of countries', () => {
  it('cuts a row in half where there are more, everywhere over them', async () => {
    root.unmount();
    document.body.innerHTML = '';
    const places = ['everywhere', 'AR', 'AT', 'AU', 'BE', 'BR', 'CA', 'CH', 'CL', 'CZ', 'DK'];
    await open({
      at: 2000,
      jobs: places.length,
      places: Object.fromEntries(places.map((place) => [place, { jobs: 1, file: place }])),
    });
    const list = page.getByRole('listbox', { name: 'Countries' });
    await expect.element(list).toBeVisible();
    const edge = () => list.element().getBoundingClientRect().bottom;
    const rows = () => list.getByRole('option').elements();
    const lastShown = () => {
      const row = rows()
        .map((option) => option.getBoundingClientRect())
        .findLast(({ top }) => top < edge());
      return row && (edge() - row.top) / row.height;
    };
    await expect.poll(lastShown).toBeCloseTo(0.5, 1);
    expect(rows().at(-1)?.getBoundingClientRect().top).toBeGreaterThan(edge());
  });

  it('is all that scrolls, with more than fit, in a short window too', async () => {
    const many = ['AR', 'AT', 'AU', 'BE', 'BR', 'CA', 'CH', 'CL', 'CZ', 'DK', 'ES', 'FI', 'FR'];
    const places = [...many, 'GR', 'IE', 'IN', 'IT', 'JP', 'MX', 'NL', 'NO', 'NZ', 'PL', 'PT'];
    for (const height of [896, 360]) {
      root.unmount();
      document.body.innerHTML = '';
      await page.viewport(414, height);
      await open({
        at: 2000,
        jobs: places.length,
        places: Object.fromEntries(places.map((place) => [place, { jobs: 1, file: place }])),
      });
      const { list, around } = scrolls();
      expect(list, String(height)).toBeGreaterThan(500);
      expect(around, String(height)).toBe(0);
    }
    await page.viewport(414, 896);
  });

  it('has theirs first and the most jobs next, and finds one by its name', async () => {
    // The ones that don't say are last, and what's wider than a country isn't a choice.
    expect(found()).toEqual([
      'Sweden260 jobs',
      'United States21,480 jobs',
      'United Kingdom2,720 jobs',
      'Germany1,140 jobs',
      'Côte d’Ivoire1 job',
      'Where they don’t say12 jobs',
    ]);
    await expect.element(find()).toHaveFocus();
    const list = page.getByRole('listbox', { name: 'Countries' });
    const { height } = list.element().getBoundingClientRect();
    await find().fill('cote');
    expect(found()).toEqual(['Côte d’Ivoire1 job']);
    // As tall as it was, so the field stays put where the panel opened upwards.
    expect(list.element().getBoundingClientRect().height).toBeCloseTo(height);
    await find().fill('atlantis');
    await expect
      .element(page.getByText('No country by that name has software jobs right now.'))
      .toBeVisible();
  });

  it('ticks every country with everywhere, and all the others with one unticked', async () => {
    root.unmount();
    document.body.innerHTML = '';
    await open({
      ...INDEX,
      places: { ...INDEX.places, everywhere: { jobs: 25_000, file: 'all' } },
    });
    const unticked = () =>
      page
        .getByRole('option', { selected: false })
        .elements()
        .map((option) => option.textContent);
    const option = (name: string) => page.getByRole('option', { name: new RegExp(`^${name}`) });
    expect(found()[0]).toBe('Everywhere25,000 jobs');
    expect(unticked()).toHaveLength(6);
    await expect
      .element(page.getByText('Remote jobs open to the ones you tick come too.'))
      .toBeVisible();

    await option('Everywhere').click();
    expect(unticked()).toEqual([]);
    await expect
      .element(page.getByText('Every country’s jobs, and new countries as they come.'))
      .toBeVisible();

    await option('Germany').click();
    expect(unticked()).toEqual(['Everywhere25,000 jobs', 'Germany1,140 jobs']);
    await expect
      .element(page.getByText('Every other country’s jobs, and new countries as they come.'))
      .toBeVisible();
    // Found by its name, with the others out of the list, it's still the one.
    await find().fill('swe');
    await option('Sweden').click();
    await find().fill('');
    expect(unticked()).toEqual(['Everywhere25,000 jobs', 'Sweden260 jobs', 'Germany1,140 jobs']);
    await option('Sweden').click();

    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(find()).not.toBeInTheDocument();
    expect(chose).toEqual([['everywhere', 'but:DE']]);
  });

  it('has the one left out first as it’s opened again, and clears with everywhere', async () => {
    root.unmount();
    document.body.innerHTML = '';
    await open(
      { ...INDEX, places: { ...INDEX.places, everywhere: { jobs: 25_000, file: 'all' } } },
      ['everywhere', 'but:DE'],
    );
    expect(found().slice(0, 3)).toEqual([
      'Everywhere25,000 jobs',
      'Germany1,140 jobs',
      'United States21,480 jobs',
    ]);
    const ticked = () => page.getByRole('option', { selected: true }).elements();
    expect(ticked()).toHaveLength(5);
    const everywhere = page.getByRole('option', { name: /^Everywhere/ });
    await everywhere.click();
    expect(ticked()).toHaveLength(7);
    await everywhere.click();
    expect(ticked()).toHaveLength(0);
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(find()).not.toBeInTheDocument();
    expect(chose).toEqual([['DE']]);
  });

  it('is what they ticked, by the keyboard too, however it’s closed', async () => {
    await userEvent.keyboard('united k{Enter}');
    // One just ticked stays where it is in the list.
    await find().fill('');
    expect(found().slice(0, 3)).toEqual([
      'Sweden260 jobs',
      'United States21,480 jobs',
      'United Kingdom2,720 jobs',
    ]);
    await expect
      .element(page.getByRole('option', { name: /^United Kingdom/ }))
      .toHaveAttribute('aria-selected', 'true');
    await find().fill('');
    await page.getByRole('option', { name: /^Sweden/ }).click();
    // Nothing until it closes: one download, not one a tick.
    expect(chose).toEqual([]);
    await userEvent.keyboard('{Escape}');
    await expect.element(find()).not.toBeInTheDocument();
    expect(chose).toEqual([['GB']]);
  });

  it('says nothing where nothing changed', async () => {
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(find()).not.toBeInTheDocument();
    expect(chose).toEqual([]);
  });
});
