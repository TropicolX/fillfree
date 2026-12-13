import { createElement, StrictMode, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { ERRORS, withCode } from '../errors/errors';
import { Failure } from '../errors/Failure';
import { showToast, Toasts } from '../ui/components/Toast';
import { CountedIn, useErrorShown } from './shown';
import type { Totals } from './totals';

/* Errors in the day's totals (SPEC 2.9): each counted by its code once as it's shown. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** What the day's totals were given, and a stand-in for them that keeps it. */
function counting() {
  const counted: string[] = [];
  const totals: Pick<Totals, 'count'> = {
    count: (name) => {
      counted.push(name);
      return Promise.resolve();
    },
  };
  return { counted, totals };
}

/** Draws `shown` under the totals, as React checks it in development: each effect run twice. */
function draw(totals: Pick<Totals, 'count'>, shown: ReactNode) {
  if (root === undefined) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const drawn = root;
  flushSync(() => {
    drawn.render(
      createElement(StrictMode, null, createElement(CountedIn.Provider, { value: totals }, shown)),
    );
  });
}

const failure = (error: { code: string; words: string }, site?: 'Greenhouse') =>
  createElement(Failure, { error, step: 'form', ...(site === undefined ? {} : { site }) });

it('counts an error once as it’s shown, by its code and its site, and again only when it’s shown again', async () => {
  const { counted, totals } = counting();

  draw(totals, failure(ERRORS.jobUnsaved, 'Greenhouse'));
  draw(totals, failure(ERRORS.jobUnsaved, 'Greenhouse'));
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(counted).toEqual([`error ${ERRORS.jobUnsaved.code} on Greenhouse`]);

  // Another in its place, then gone and the first shown again.
  draw(totals, failure(ERRORS.whyUnkept));
  draw(totals, null);
  draw(totals, failure(ERRORS.jobUnsaved, 'Greenhouse'));
  expect(counted).toEqual([
    `error ${ERRORS.jobUnsaved.code} on Greenhouse`,
    `error ${ERRORS.whyUnkept.code}`,
    `error ${ERRORS.jobUnsaved.code} on Greenhouse`,
  ]);
});

it('counts nothing for words with no code, or where the page gives no totals', async () => {
  const { counted, totals } = counting();

  draw(
    totals,
    createElement(Failure, { error: { words: 'Stopped, as you asked.' }, step: 'form' }),
  );
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(counted).toEqual([]);

  root?.unmount();
  root = undefined;
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(failure(ERRORS.jobUnsaved));
  });
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(counted).toEqual([]);
});

it('counts a toast that says an error by its code as it’s shown, and one that says none not at all', async () => {
  const { counted, totals } = counting();
  draw(totals, createElement(Toasts));

  showToast({ text: 'Job saved.' });
  await expect.element(page.getByText('Job saved.')).toBeVisible();
  showToast({ text: withCode(ERRORS.moveUnkept) });
  await expect.element(page.getByText(withCode(ERRORS.moveUnkept))).toBeVisible();

  expect(counted).toEqual([`error ${ERRORS.moveUnkept.code}`]);
});

it('counts a code again that went and came back in the same place', () => {
  const { counted, totals } = counting();
  function Shown({ code }: { code: string | undefined }) {
    useErrorShown(code);
    return null;
  }
  const { code } = ERRORS.jobUnsaved;

  draw(totals, createElement(Shown, { code }));
  draw(totals, createElement(Shown, { code: undefined }));
  draw(totals, createElement(Shown, { code }));
  expect(counted).toEqual([`error ${code}`, `error ${code}`]);
});
