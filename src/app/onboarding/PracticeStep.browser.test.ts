import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { PracticeStep } from './PracticeStep';

/* The practice run as it opens, over what they've told fillfree. The run itself is e2e's. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

type Props = Parameters<typeof PracticeStep>[0];

describe('the practice run, before what they’ve told is read', () => {
  it('has its title at once, says what it waits for once that’s long, and then its form', async () => {
    const read = Promise.withResolvers<null>();
    const shown = (root = createRoot(document.body.appendChild(document.createElement('div'))));
    const sources = {
      settings: { get: () => read.promise },
      profiles: { get: () => read.promise, list: () => Promise.resolve([]) },
      bank: { standingAnswers: () => Promise.resolve([]) },
    } as unknown as Pick<Props, 'settings' | 'profiles' | 'bank'>;
    flushSync(() => {
      shown.render(
        createElement(PracticeStep, {
          ...sources,
          bar: null,
          onSubmit: () => undefined,
          onAddResume: () => undefined,
        }),
      );
    });
    const waits = page.getByRole('status').filter({ hasText: 'Getting the form ready' });
    expect(page.getByRole('heading', { level: 1 }).element().textContent).toBe('watch it work.');
    expect(waits.elements()).toEqual([]);
    await expect.element(waits).toBeVisible();
    read.resolve(null);
    await expect.element(page.getByRole('form')).toBeVisible();
    await expect.poll(() => waits.elements()).toEqual([]);
  });
});
