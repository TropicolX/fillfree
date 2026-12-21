import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { Button } from './Button';
import { Segmented } from './Tabs';
import tabs from './tabs.module.css';

/*
 * What hover and press lay over a control (DESIGN 5.1, "Dark's cobalt takes white words"): the
 * cobalt's veil is its white words' in light and ink in dark, so it deepens there; every other
 * control's is its own words.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  delete document.documentElement.dataset['theme'];
  document.body.replaceChildren();
});

/** The colour of each control's veil in `theme`: the main button, a lit pill, a quiet button. */
async function veils(theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        Fragment,
        null,
        createElement(Button, {
          variant: 'primary',
          onPress: () => undefined,
          children: 'Fill it',
        }),
        createElement(Button, { variant: 'secondary', onPress: () => undefined, children: 'Skip' }),
        createElement(Segmented, {
          label: 'Sentences',
          options: [
            { id: 'short', title: 'Short' },
            { id: 'long', title: 'Long' },
          ],
          value: 'short',
          onChange: () => undefined,
        }),
      ),
    );
  });
  const main = page.getByRole('button', { name: 'Fill it' });
  await expect.element(main).toBeVisible();
  const lit = page
    .getByRole('radio', { name: 'Short' })
    .element()
    .closest(`.${tabs['pill'] ?? ''}`);
  if (lit === null) throw new Error('No lit pill.');
  const veil = (element: Element) => getComputedStyle(element, '::after').backgroundColor;
  const seen = {
    main: veil(main.element()),
    lit: veil(lit),
    quiet: veil(page.getByRole('button', { name: 'Skip' }).element()),
    quietWords: getComputedStyle(page.getByRole('button', { name: 'Skip' }).element()).color,
  };
  root.unmount();
  root = undefined;
  host.remove();
  delete document.documentElement.dataset['theme'];
  return seen;
}

it('veils the cobalt with its white words in light and deepens it with ink in dark', async () => {
  const [light, dark] = [await veils('light'), await veils('dark')];

  expect(light.main).toBe('rgb(255, 255, 255)');
  expect(light.lit).toBe('rgb(255, 255, 255)');
  expect(dark.main).toBe('rgb(14, 15, 26)');
  expect(dark.lit).toBe('rgb(14, 15, 26)');
  // A quiet button's veil is its own words, in both themes.
  expect(light.quiet).toBe(light.quietWords);
  expect(dark.quiet).toBe(dark.quietWords);
});
