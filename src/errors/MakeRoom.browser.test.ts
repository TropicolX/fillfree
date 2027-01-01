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
}: {
  error?: ErrorEntry;
  clear?: () => Promise<unknown>;
  any?: boolean;
  picks?: boolean;
} = {}) {
  const clearJobs = vi.fn(clear);
  const value: Clearable = {
    hasJobs: () => Promise.resolve(any),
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
          : createElement(Failure, { error, step: 'settings' }),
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

  it('isn’t under a failure that isn’t to save', async () => {
    show({ error: ERRORS.boardUnreached });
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
    await expect.element(made).toHaveTextContent('There’s room now. Try that again.');
    await expect.element(made).toHaveFocus();
    expect(clearJobs).toHaveBeenCalledTimes(1);
    expect(dialog().elements()).toEqual([]);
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

  it('says what they can do themselves where fillfree keeps no jobs', async () => {
    const clearJobs = show({ any: false });
    noRoom();
    await way().click();
    await expect.element(dialog()).toMatchTextContent(/Delete some files you don’t need/);
    expect(dialog().getByRole('button', { name: 'Clear those jobs' }).elements()).toEqual([]);
    await dialog().getByRole('button', { name: 'OK' }).click();
    await expect.poll(() => dialog().elements()).toEqual([]);
    expect(clearJobs).not.toHaveBeenCalled();
  });
});
