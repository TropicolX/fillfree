import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { PinStep } from './PinStep';
import type { ToolbarApi } from './pinned';

/*
 * "Pin it" while it waits for the pin (DESIGN 5.4): the dot beside the line that says the page is
 * watching breathes for as long as it watches, fillfree's one loop, and goes with the pin.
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

function show(api: ToolbarApi) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(PinStep, {
        bar: null,
        toolbar: api,
        browser: 'chrome',
        onPinned: () => undefined,
        onContinue: () => undefined,
      }),
    );
  });
}

const WATCHING = 'This page notices the moment it’s pinned, with nothing more to click.';

/** The dot before the line that says the page is watching. */
async function dot() {
  const line = page.getByText(WATCHING);
  await expect.element(line).toBeVisible();
  const found = line.element().querySelector('span');
  if (found === null) throw new Error('no dot');
  return found;
}

describe('"pin it" while it waits', () => {
  it('breathes the dot while it watches, and nothing loops once it’s pinned', async () => {
    await withMotion();
    const browser = toolbar();
    show(browser.api);
    const breaths = (await dot()).getAnimations().map((breath) => breath.effect?.getTiming());
    expect(breaths).toEqual([
      expect.objectContaining({ duration: 1000, iterations: Infinity, direction: 'alternate' }),
    ]);

    browser.pin();
    await expect.element(page.getByText(WATCHING)).not.toBeInTheDocument();
    const loops = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations === Infinity);
    expect(loops).toEqual([]);
  });

  it('keeps the dot still with reduced motion', async () => {
    show(toolbar().api);
    expect((await dot()).getAnimations()).toEqual([]);
  });
});
