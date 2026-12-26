import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import type { BoardIndex } from '../../job-board/places';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { BoardCard } from './BoardCard';

/* The card that asks where they'd work, and the full list under its "More countries". */

const JOBS = {
  US: 21_480,
  GB: 2720,
  DE: 1140,
  FR: 860,
  PL: 740,
  ES: 650,
  NL: 480,
  IE: 390,
  SE: 260,
};
const INDEX: BoardIndex = {
  at: 2000,
  jobs: 27_310,
  places: Object.fromEntries(
    Object.entries({ ...JOBS, CI: 3, unsaid: 12, EU: 40, everywhere: 27_310 }).map(
      ([place, jobs]) => [place, { jobs, file: place }],
    ),
  ),
};

let root: Root;
let chosen: (readonly string[])[];
beforeEach(async () => {
  // As wide as the card: focus going back to a chip out of sight would scroll it under the pointer.
  await page.viewport(1000, 896);
  chosen = [];
  const host = document.createElement('div');
  host.style.width = '960px';
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  root.unmount();
  document.body.innerHTML = '';
  await page.viewport(414, 896);
});

async function show(over: Partial<Parameters<typeof BoardCard>[0]> = {}) {
  root.render(
    createElement(
      ShownAt.Provider,
      { value: { step: 'jobs' } },
      createElement(BoardCard, {
        index: INDEX,
        theirs: ['SE', 'EU'],
        files: undefined,
        onChoose: (places) => chosen.push(places),
        onNotNow: () => undefined,
        again: () => undefined,
        onGone: () => undefined,
        ...over,
      }),
    ),
  );
  await expect.element(page.getByText('Where would you work?')).toBeVisible();
}

const countries = () => page.getByRole('toolbar', { name: 'Where would you work?' });
const names = () =>
  countries()
    .getByRole('button')
    .elements()
    .map(
      (chip) => `${chip.getAttribute('aria-pressed') === 'true' ? '✓ ' : ''}${chip.textContent}`,
    );
const chip = (name: string) => countries().getByRole('button', { name: new RegExp(`^${name}`) });
const go = () => page.getByRole('button', { name: 'Show the jobs' }).click();

describe('the card that asks where they’d work', () => {
  it('offers theirs ticked, the biggest where they can work, and how many jobs each has', async () => {
    await show();
    await expect
      .element(page.getByText('27,310 open now, read from the employers’ own job boards.'))
      .toBeVisible();
    expect(names()).toEqual([
      '✓ Sweden260 jobs',
      'Germany1,140 jobs',
      'France860 jobs',
      'Poland740 jobs',
      'Spain650 jobs',
      'Netherlands480 jobs',
      'Everywhere27,310 jobs',
    ]);
    await chip('Poland').click();
    await go();
    expect(chosen).toEqual([['SE', 'PL']]);
  });

  it('wants one ticked first', async () => {
    await show();
    await chip('Sweden').click();
    await go();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Tick a country first.');
    expect(chosen).toEqual([]);
    await chip('Spain').click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('takes ones from the full list, found by name, in place of the last not ticked', async () => {
    await show();
    await page.getByRole('button', { name: 'More countries' }).click();
    const found = () =>
      page
        .getByRole('option')
        .elements()
        .map((option) => option.textContent);
    // Theirs first, then the biggest; the ones that don't say, last. What's wider isn't a choice.
    expect(found()).toEqual([
      'Everywhere27,310 jobs',
      'Sweden260 jobs',
      'United States21,480 jobs',
      'United Kingdom2,720 jobs',
      'Germany1,140 jobs',
      'France860 jobs',
      'Poland740 jobs',
      'Spain650 jobs',
      'Netherlands480 jobs',
      'Ireland390 jobs',
      'Côte d’Ivoire3 jobs',
      'Where they don’t say12 jobs',
    ]);
    const find = page.getByRole('combobox', { name: 'Find a country' });
    await expect.element(find).toHaveFocus();
    const top = find.element().getBoundingClientRect().top;
    await userEvent.keyboard('united k{Enter}');
    expect(found()).toEqual(['United Kingdom2,720 jobs']);
    // The field stays where it is under what they type, with one found as with them all.
    expect(find.element().getBoundingClientRect().top).toBeCloseTo(top);
    await find.fill('cote');
    expect(found()).toEqual(['Côte d’Ivoire3 jobs']);
    await find.fill('atlantis');
    await expect
      .element(page.getByText('No country by that name has software jobs right now.'))
      .toBeVisible();
    // However it's closed, it's what they ticked.
    await userEvent.keyboard('{Escape}');
    await expect.element(find).not.toBeInTheDocument();
    await expect.element(chip('United Kingdom')).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual([
      '✓ Sweden260 jobs',
      'Germany1,140 jobs',
      'France860 jobs',
      'Poland740 jobs',
      'Spain650 jobs',
      '✓ United Kingdom2,720 jobs',
      'Everywhere27,310 jobs',
    ]);
    // Unticked on the card, it's still offered.
    await chip('United Kingdom').click();
    expect(names().at(-2)).toBe('United Kingdom2,720 jobs');
    await go();
    expect(chosen).toEqual([['SE']]);
  });

  it('ticks them all with everywhere, here or in the full list, and unticks one of them', async () => {
    await show();
    const unticked = () =>
      names()
        .filter((name) => !name.startsWith('✓'))
        .map((name) => name.replace(/[\d,]+ jobs$/, ''));
    await chip('Everywhere').click();
    expect(unticked()).toEqual([]);
    await chip('Spain').click();
    expect(unticked()).toEqual(['Spain', 'Everywhere']);

    // One unticked in the full list is offered here, to tick again.
    await page.getByRole('button', { name: 'More countries' }).click();
    await page.getByRole('option', { name: /^Ireland/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
    expect(unticked()).toEqual(['Spain', 'Ireland', 'Everywhere']);
    await chip('Spain').click();
    await go();
    expect(chosen).toEqual([['everywhere', 'but:IE']]);

    await chip('Everywhere').click();
    expect(unticked()).toEqual([]);
    await chip('Everywhere').click();
    expect(unticked()).toHaveLength(7);
    await chip('Germany').click();
    await go();
    expect(chosen.at(-1)).toEqual(['DE']);
  });

  it('ticks a country with no jobs yet with everywhere too, and leaves it out once pressed', async () => {
    await show({ theirs: ['NZ'] });
    await chip('Everywhere').click();
    expect(names().every((name) => name.startsWith('✓'))).toBe(true);
    await chip('New Zealand').click();
    await go();
    expect(chosen).toEqual([['everywhere', 'but:NZ']]);
  });

  it('waits with what they chose while the jobs come', async () => {
    await show({ files: 'coming' });
    await expect.element(page.getByRole('button', { name: 'Getting the jobs…' })).toBeVisible();
    expect(countries().element().closest('[inert]')).not.toBeNull();
    await expect.element(page.getByRole('button', { name: 'Not now' })).not.toBeInTheDocument();
  });
});
