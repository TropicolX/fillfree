import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { ThemePreference } from '../ui/theme';
import { firstTheme, ThemeProvider, useTheme } from './theme';

/* The theme a page is drawn in: the one saved, without the page waiting blank for it to be read. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** Settings whose theme is read once it's told. */
function heldTheme() {
  const read = Promise.withResolvers<ThemePreference>();
  // `get` is asked for the theme alone here.
  const settings = { get: () => read.promise } as unknown as Parameters<typeof firstTheme>[0];
  return { settings, read };
}

describe('firstTheme', () => {
  it('is the one saved, where that’s read in time', async () => {
    const { settings, read } = heldTheme();
    read.resolve('dark');
    await expect(firstTheme(settings)).resolves.toMatchObject({ initial: 'dark' });
  });

  it('is the system’s where the one saved can’t be read', async () => {
    const { settings, read } = heldTheme();
    read.reject(new Error('The disk is broken.'));
    const { initial, saved } = await firstTheme(settings);
    expect(initial).toBe('system');
    await expect(saved).resolves.toBe('system');
  });

  it('doesn’t hold the page for one that’s slow to read', async () => {
    const { settings, read } = heldTheme();
    const began = performance.now();
    const { initial, saved } = await firstTheme(settings);
    expect(initial).toBe('system');
    expect(performance.now() - began).toBeLessThan(290);
    read.resolve('dark');
    await expect(saved).resolves.toBe('dark');
  });
});

describe('ThemeProvider', () => {
  const pressed: { choose?: (next: ThemePreference) => Promise<void> } = {};
  function Shown() {
    const { preference, choose } = useTheme();
    pressed.choose = choose;
    return createElement('p', null, preference);
  }
  function show(saved: Promise<ThemePreference>) {
    const host = document.body.appendChild(document.createElement('div'));
    const made = (root = createRoot(host));
    flushSync(() => {
      made.render(
        createElement(ThemeProvider, {
          initial: 'light',
          saved,
          settings: { set: () => Promise.resolve() },
          children: createElement(Shown),
        }),
      );
    });
    return host;
  }

  it('takes the one saved, once it’s read', async () => {
    const saved = Promise.withResolvers<ThemePreference>();
    const host = show(saved.promise);
    expect(document.documentElement.dataset['theme']).toBe('light');
    saved.resolve('dark');
    await expect.poll(() => host.textContent).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('keeps a choice made before the one saved was read', async () => {
    const saved = Promise.withResolvers<ThemePreference>();
    const host = show(saved.promise);
    await pressed.choose?.('system');
    saved.resolve('dark');
    await saved.promise;
    await expect.poll(() => host.textContent).toBe('system');
  });
});
