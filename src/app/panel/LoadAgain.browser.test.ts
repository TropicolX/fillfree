import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/base.css';
import '../../ui/tokens.css';
import { LoadAgain } from './LoadAgain';

/* The panel beside a page it can't read until it's loaded again, which clears what's typed there. */

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.innerHTML = '';
});

function show(typed: boolean | Promise<boolean>) {
  const reloaded = vi.fn();
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(LoadAgain, { isTypedIn: () => Promise.resolve(typed), onReload: reloaded }),
    );
  });
  return reloaded;
}

const press = () => page.getByRole('button', { name: 'Load it again' });
const asked = () => page.getByRole('dialog', { name: 'Load this page again?' });

describe('a page that has to be loaded again', () => {
  it('is, at the press, where nothing’s typed into it', async () => {
    const reloaded = show(false);
    await expect.element(page.getByRole('alert')).toBeVisible();

    await press().click();

    await expect.poll(() => reloaded.mock.calls.length).toBe(1);
    expect(asked().elements()).toEqual([]);
  });

  it('asks first where something is, and leaves it be at “Not now” or Escape', async () => {
    const reloaded = show(true);

    await press().click();
    await expect.element(asked()).toBeVisible();
    await expect
      .element(asked())
      .toMatchTextContent(/What you’ve put into it will be cleared\. Copy anything you want/);
    await asked().getByRole('button', { name: 'Not now' }).click();
    await expect.poll(() => asked().elements()).toEqual([]);
    await expect.element(press()).toHaveFocus();

    await press().click();
    await expect.element(asked()).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => asked().elements()).toEqual([]);
    expect(reloaded).not.toHaveBeenCalled();
  });

  it('isn’t, nor asked about, where the page answers once they’ve gone to another tab', async () => {
    let answer: (typed: boolean) => void = () => undefined;
    const reloaded = show(
      new Promise((done) => {
        answer = done;
      }),
    );
    await press().click();
    // A page that's slow to say shows that it's being asked.
    await expect.element(page.getByText('Checking what’s typed in it')).toBeVisible();

    root?.unmount();
    root = undefined;
    answer(false);
    await new Promise((done) => setTimeout(done, 50));

    expect(reloaded).not.toHaveBeenCalled();
  });

  it('is loaded again once they say so', async () => {
    const reloaded = show(true);

    await press().click();
    await asked().getByRole('button', { name: 'Load it again' }).click();

    expect(reloaded).toHaveBeenCalledTimes(1);
    await expect.poll(() => asked().elements()).toEqual([]);
  });
});
