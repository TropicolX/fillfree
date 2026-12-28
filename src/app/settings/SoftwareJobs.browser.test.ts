import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { BoardNow } from '../feed/job-board';
import { SoftwareJobs } from './SoftwareJobs';

/* Settings' "Software jobs": the countries whose jobs they see, to turn on, change and turn off. */

const AT = { files: 1000, startupJobs: 0 };
const INDEX = {
  at: 1,
  jobs: 9,
  places: { SE: { jobs: 5, file: 'SE' }, DE: { jobs: 4, file: 'DE' } },
};

let root: Root;
let now: BoardNow;
let changed: () => void;
let chosen: (readonly string[])[];
beforeEach(() => {
  chosen = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  document.body.innerHTML = '';
});

function show(at: BoardNow, ask: () => Promise<boolean> = () => Promise.resolve(true)) {
  now = at;
  const board = {
    now: {
      subscribe: (tell: () => void) => {
        changed = tell;
        return () => undefined;
      },
      value: () => now,
    },
    choose: (places: readonly string[]) => {
      chosen.push(places);
      now = { ...now, places };
      changed();
      return Promise.resolve();
    },
    ask,
  };
  root.render(
    createElement(
      ShownAt.Provider,
      { value: { step: 'settings' } },
      createElement(SoftwareJobs, { board }),
    ),
  );
}

describe('Settings’ “Software jobs”', () => {
  it('turns them on in the countries they choose, and off with none', async () => {
    let asked = 0;
    show({ places: [], index: INDEX, here: 1, at: AT }, () => {
      asked += 1;
      return Promise.resolve(true);
    });
    await page.getByRole('button', { name: 'Choose countries' }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(page.getByText('Germany and Sweden')).toBeVisible();

    await page.getByRole('button', { name: 'Change countries' }).click();
    await page.getByRole('option', { name: /^Germany/ }).click();
    await page.getByRole('option', { name: /^Sweden/ }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.element(page.getByRole('button', { name: 'Choose countries' })).toBeVisible();
    expect(chosen).toEqual([['DE', 'SE'], []]);
    // The files are asked for as soon as they're chosen, not when the Jobs page is opened.
    expect(asked).toBe(2);
  });

  it('names every one of them', async () => {
    show({ places: ['SE', 'DE', 'NO', 'FI'], index: INDEX, here: 1, at: AT });
    await expect.element(page.getByText('Sweden, Germany, Norway and Finland')).toBeVisible();
  });

  it('says it’s everywhere, or jobs that don’t say where, as a sentence starts', async () => {
    show({ places: ['everywhere'], index: INDEX, here: 1, at: AT });
    await expect.element(page.getByText('Everywhere')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    now = { places: ['everywhere', 'but:DE', 'but:NO'], index: INDEX, here: 1, at: AT };
    changed();
    await expect.element(page.getByText('Everywhere but Germany and Norway')).toBeVisible();
    now = { places: ['unsaid'], index: INDEX, here: 1, at: AT };
    changed();
    await expect.element(page.getByText('Places they don’t name')).toBeVisible();
  });

  it('says where the countries couldn’t be had, and tries again', async () => {
    let comes = false;
    show({ places: null, index: undefined, here: 1, at: AT }, () => {
      if (comes) {
        now = { places: null, index: INDEX, here: 1, at: AT };
        changed();
      }
      return Promise.resolve(comes);
    });
    await expect.element(page.getByRole('alert')).toBeVisible();
    await expectReportIt('E611', 'settings');
    comes = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await page.getByRole('button', { name: 'Choose countries' }).click();
    await expect.element(page.getByRole('option', { name: /^Sweden/ })).toBeVisible();
  });
});
