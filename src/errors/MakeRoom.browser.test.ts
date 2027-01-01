import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../ui/base.css';
import '../ui/tokens.css';
import { setLogSink } from '../lib/logger';
import { ERRORS, type ErrorEntry } from './errors';
import { Failure } from './Failure';
import { ClearableHere, type Clearable } from './MakeRoom';
import { NotSaved } from './NotSaved';

/* A failure to save with no room on the computer, as the background or another page found it. */

let root: Root | undefined;
let others: BroadcastChannel;
beforeEach(() => {
  others = new BroadcastChannel('fillfree-room');
});
afterEach(async () => {
  root?.unmount();
  root = undefined;
  document.body.innerHTML = '';
  others.postMessage([]);
  others.close();
  await new Promise((done) => setTimeout(done, 20));
});

const COUNTRIES = '#/settings/jobs';
function show({
  error = ERRORS.settingSaved,
  clear = () => Promise.resolve(),
  any = true,
  picks = false,
  lowercase = false,
}: {
  error?: ErrorEntry;
  clear?: () => Promise<unknown>;
  /** Whether any jobs are kept here, or that it can't be told. */
  any?: boolean | 'unread';
  picks?: boolean;
  lowercase?: boolean;
} = {}) {
  const clearJobs = vi.fn(clear);
  const value: Clearable = {
    hasJobs: () =>
      any === 'unread' ? Promise.reject(new Error('The store is closed.')) : Promise.resolve(any),
    clearJobs,
    countries: COUNTRIES,
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ClearableHere.Provider,
        { value },
        picks
          ? createElement(NotSaved, { again: () => Promise.resolve(), step: 'settings' })
          : createElement(Failure, { error, step: 'settings', lowercase }),
      ),
    );
  });
  return clearJobs;
}
const noRoom = () => {
  others.postMessage(['settings']);
};

const way = () => page.getByRole('button', { name: 'Make room' });
const dialog = () => page.getByRole('dialog', { name: 'Make room on this computer' });

describe('what didn’t save, with no room on the computer', () => {
  it('says why, and how to make some, only where that’s why', async () => {
    show();
    expect(way().elements()).toEqual([]);

    noRoom();
    await expect.element(way()).toBeVisible();
    await expect
      .element(page.getByText('This computer has no room left for it.', { exact: false }))
      .toBeVisible();

    others.postMessage([]);
    await expect.poll(() => way().elements()).toEqual([]);
  });

  it('is under a pick that wasn’t kept too', async () => {
    show({ picks: true });
    noRoom();
    await expect.element(way()).toBeVisible();
  });

  it.each([
    ['a contact the panel couldn’t add', ERRORS.personUnkept],
    ['a contact it couldn’t take off again', ERRORS.personNotOff],
    ['a company found and not added', ERRORS.companyUnkept],
    ['a backup not restored', ERRORS.backupRead],
    ['a resume read and not kept', ERRORS.resumeUnread],
    ['where to apply, found and not kept', ERRORS.boardsUnreached],
  ])('is under one whose code is the page’s, a file’s or a site’s: %s', async (_, error) => {
    show({ error });
    noRoom();
    await expect.element(way()).toBeVisible();
  });

  it('is in lower case on the welcome, as all its words are', async () => {
    show({ lowercase: true });
    noRoom();
    await expect.element(page.getByRole('button', { name: 'make room' })).toBeVisible();
    await expect.element(page.getByText(/^this computer has no room left for it\./u)).toBeVisible();
  });

  it.each([
    ['a site that didn’t answer', ERRORS.boardUnreached],
    ['a message the browser didn’t copy', ERRORS.noteNotCopied],
    ['something kept that couldn’t be read', ERRORS.goalUnread],
    ['words that couldn’t be looked through', ERRORS.storyUnheard],
  ])('isn’t under a failure that isn’t to save: %s', async (_, error) => {
    show({ error });
    noRoom();
    await new Promise((done) => setTimeout(done, 50));
    expect(way().elements()).toEqual([]);
  });

  it('clears the jobs kept here, then says to try again', async () => {
    const clearJobs = show();
    noRoom();
    await way().click();
    await expect.element(dialog()).toMatchTextContent(/Nothing you wrote, saved or sent goes/);
    await expect
      .element(dialog().getByRole('link', { name: 'Keep fewer countries' }))
      .toHaveAttribute('href', COUNTRIES);

    await dialog().getByRole('button', { name: 'Clear those jobs' }).click();

    const made = page.getByRole('status').filter({ hasText: 'There’s room now.' });
    await expect.element(made).toHaveTextContent('There’s room now.');
    await expect.element(made).toHaveFocus();
    expect(clearJobs).toHaveBeenCalledTimes(1);
    expect(dialog().elements()).toEqual([]);
  });

  it('waits on its button while they’re cleared, and still says there’s room once a save has gone in', async () => {
    const cleared = Promise.withResolvers<undefined>();
    show({ clear: () => cleared.promise });
    noRoom();
    await way().click();
    await dialog().getByRole('button', { name: 'Clear those jobs' }).click();
    await expect.element(dialog().getByRole('button', { name: 'Clearing' })).toBeVisible();

    others.postMessage([]);
    cleared.resolve(undefined);
    await expect.element(page.getByText('There’s room now.')).toBeVisible();
  });

  it('offers it again where the save still finds no room after', async () => {
    show({ picks: true });
    noRoom();
    await way().click();
    await dialog().getByRole('button', { name: 'Clear those jobs' }).click();
    await expect.element(page.getByText('There’s room now.')).toBeVisible();

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(way()).toBeVisible();
    expect(page.getByText('There’s room now.').elements()).toEqual([]);
  });

  it('says so where they can’t be cleared, and stays open to try again', async () => {
    const restore = setLogSink(() => undefined);
    show({ clear: () => Promise.reject(new Error('The store is closed.')) });
    noRoom();
    await way().click();
    await dialog().getByRole('button', { name: 'Clear those jobs' }).click();

    await expect.element(dialog().getByRole('alert')).toHaveTextContent(ERRORS.roomUnmade.words);
    // Not offered again inside its own failure.
    expect(dialog().getByText('Make room', { exact: true }).elements()).toEqual([]);
    restore();
  });

  it.each([
    ['keeps no jobs', false],
    ['can’t tell', 'unread'],
  ] as const)('says what they can do themselves where fillfree %s', async (_, any) => {
    const clearJobs = show({ any });
    noRoom();
    await way().click();
    await expect.element(dialog()).toMatchTextContent(/Delete some files you don’t need/);
    expect(dialog().getByRole('button', { name: 'Clear those jobs' }).elements()).toEqual([]);
    await dialog().getByRole('button', { name: 'OK' }).click();
    await expect.poll(() => dialog().elements()).toEqual([]);
    expect(clearJobs).not.toHaveBeenCalled();
  });
});
