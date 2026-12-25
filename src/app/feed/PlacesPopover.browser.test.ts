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
beforeEach(async () => {
  chose = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(PlacesPopover, {
      index: INDEX,
      chosen: ['SE'],
      onChoose: (places) => chose.push(places),
      children: createElement(Button, { variant: 'secondary', children: 'Countries' }),
    }),
  );
  await page.getByRole('button', { name: 'Countries' }).click();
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

describe('the list of countries', () => {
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
