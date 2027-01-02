import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { PinStep } from './PinStep';
import type { ToolbarApi } from './pinned';

/*
 * "Your toolbar" while it waits for the pin: the mark beside its line moves for as long as it waits,
 * and goes with the pin; and the ways on, with a browser that says when it's pinned and one that
 * doesn't.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

interface Change {
  isOnToolbar?: boolean;
}

/** A browser's toolbar without fillfree on it, until `pin`, which its event says at once. */
function toolbar() {
  let on = false;
  const listeners = new Set<(change: Change) => void>();
  const api: ToolbarApi = {
    getUserSettings: () => Promise.resolve({ isOnToolbar: on }),
    onUserSettingsChanged: {
      addListener: (listener) => {
        listeners.add(listener);
      },
      removeListener: (listener) => {
        listeners.delete(listener);
      },
    },
  };
  const pin = () => {
    on = true;
    for (const listener of listeners) listener({ isOnToolbar: true });
  };
  return { api, pin };
}

/** The step over this toolbar, and what its way on said each time: whether it's finished. */
function show(api: ToolbarApi) {
  const went: boolean[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(PinStep, {
        bar: null,
        own: undefined,
        toolbar: api,
        browser: 'chrome',
        onPinned: () => undefined,
        onContinue: (finished) => went.push(finished),
      }),
    );
  });
  return went;
}

const waiting = () => page.getByRole('status').filter({ hasText: 'Waiting for you to pin it' });
const title = () => page.getByRole('heading', { level: 1 });
const loops = () =>
  document
    .getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().iterations === Infinity);

describe('"your toolbar" while it waits', () => {
  it('moves the mark beside its line for as long as it waits, and nothing once it’s pinned', async () => {
    await withMotion();
    const browser = toolbar();
    show(browser.api);
    await expect.element(waiting()).toBeVisible();
    await expect.poll(() => loops().length).toBeGreaterThan(0);

    browser.pin();
    await expect.element(title()).toHaveTextContent('fillfree is pinned.');
    await expect.element(waiting()).not.toBeInTheDocument();
    expect(loops()).toEqual([]);
  });

  it('holds still with reduced motion', async () => {
    show(toolbar().api);
    await expect.element(waiting()).toBeVisible();
    expect(loops()).toEqual([]);
  });

  it('goes on without it, the step not finished, and finished once it’s pinned', async () => {
    const browser = toolbar();
    const went = show(browser.api);
    await page.getByRole('button', { name: 'Go on without pinning' }).click();
    expect(went).toEqual([false]);
    browser.pin();
    await page.getByRole('button', { name: 'Try it on a practice form' }).click();
    expect(went).toEqual([false, true]);
  });

  it('says it’s pinned aloud at once, and in its title once the drawing has shown it', async () => {
    await withMotion();
    const browser = toolbar();
    show(browser.api);
    await expect.element(waiting()).toBeVisible();
    browser.pin();
    await expect
      .element(page.getByRole('status').filter({ hasText: 'fillfree is pinned.' }))
      .toBeInTheDocument();
    expect(document.querySelector('h1')?.textContent).toBe('pin it to your toolbar.');
    await expect.element(title()).toHaveTextContent('fillfree is pinned.');
  });
});

it('has its page there before the browser has said, and asks nothing yet', async () => {
  const went = show({ getUserSettings: () => new Promise(() => undefined) });
  expect(document.querySelector('h1')?.textContent).toBe('pin it to your toolbar.');
  expect(waiting().elements()).toEqual([]);
  expect(page.getByRole('button').elements()).toEqual([]);
  await userEvent.keyboard('{Enter}');
  expect(went).toEqual([]);
});

it('has its button ready in a browser that can’t say when', async () => {
  const went = show({});
  await expect
    .element(page.getByText('Continue once it’s pinned. This browser doesn’t say when.'))
    .toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  expect(went).toEqual([true]);
});
