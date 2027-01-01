import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { BoardNow, JobBoard } from '../feed/job-board';
import { JobBoardSetting } from './JobBoardSetting';

/* Settings' "Job board": the countries whose jobs they see, to turn on, change and turn off. */

const AT = { files: 1000, startupJobs: 0 };
const COUNTS = { jobs: 1_400, places: { DE: 1140, SE: 260 } };

let root: Root;
let now: BoardNow | undefined;
const listeners = new Set<() => void>();
const changed = () => {
  for (const each of listeners) each();
};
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

function show(at: BoardNow | 'unread', ask: JobBoard['ask'] = () => Promise.resolve(true)) {
  now = at === 'unread' ? undefined : at;
  const board = {
    now: {
      subscribe: (tell: () => void) => {
        listeners.add(tell);
        return () => listeners.delete(tell);
      },
      value: () => now,
      isUnread: () => now === undefined,
    },
    choose: (places: readonly string[]) => {
      chosen.push(places);
      if (now !== undefined) now = { ...now, places };
      changed();
      return Promise.resolve();
    },
    ask,
  };
  root.render(
    createElement(
      ShownAt.Provider,
      { value: { step: 'settings' } },
      createElement(JobBoardSetting, { board }),
    ),
  );
}

describe('Settings’ “Job board”', () => {
  it('turns them on in the countries they choose, and off with none', async () => {
    let asked = 0;
    show({ places: [], counts: COUNTS, here: 1, at: AT }, () => {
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
    show({ places: ['SE', 'DE', 'NO', 'FI'], counts: COUNTS, here: 1, at: AT });
    await expect.element(page.getByText('Sweden, Germany, Norway and Finland')).toBeVisible();
  });

  it('says it’s everywhere, or jobs that don’t say where, as a sentence starts', async () => {
    show({ places: ['everywhere'], counts: COUNTS, here: 1, at: AT });
    await expect.element(page.getByText('Everywhere')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Change countries' })).toBeVisible();
    now = { places: ['everywhere', 'but:DE', 'but:NO'], counts: COUNTS, here: 1, at: AT };
    changed();
    await expect.element(page.getByText('Everywhere but Germany and Norway')).toBeVisible();
    now = { places: ['unsaid'], counts: COUNTS, here: 1, at: AT };
    changed();
    await expect.element(page.getByText('Places they don’t name')).toBeVisible();
  });

  it('says where it can’t be read, until it can', async () => {
    show('unread');
    await expect
      .element(page.getByRole('alert'))
      .toMatchTextContent(/^fillfree couldn’t read these settings\./);
    await expectReportIt('E108', 'settings');
    now = { places: ['SE'], counts: COUNTS, here: 1, at: AT };
    changed();
    await expect.element(page.getByText('Sweden', { exact: true })).toBeVisible();
    expect(page.getByRole('alert').elements()).toHaveLength(0);
  });

  it('says where the countries couldn’t be had, and tries again', async () => {
    let comes = false;
    const asked = new Set<unknown>();
    show({ places: ['SE'], counts: undefined, here: 0, at: AT }, (only) => {
      asked.add(only);
      if (comes) {
        now = { places: ['SE'], counts: COUNTS, here: 0, at: AT };
        changed();
      }
      return Promise.resolve(comes);
    });
    // The ones the list starts with are said before they've chosen any.
    await expect.element(page.getByText('Sweden', { exact: true })).toBeVisible();
    await expect.element(page.getByRole('alert')).toBeVisible();
    await expectReportIt('E611', 'settings');
    comes = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading').first()).toHaveFocus();
    await page.getByRole('button', { name: 'Change countries' }).click();
    await expect.element(page.getByRole('option', { name: /^Sweden/ })).toBeVisible();
    // Opening Settings downloads no jobs.
    expect([...asked]).toEqual(['counts']);
  });
});
