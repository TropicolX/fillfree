import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../tokens.css';
import '../base.css';
import { ErrorCode } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { ErrorState } from './States';
import { splitAtHyphens } from './whole.fixture';

/*
 * An error state's code (DESIGN.md section 7): under the state, lined up with its words, and kept
 * out of what's announced, so the words are said alone.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(withButton: boolean) {
  const host = document.createElement('div');
  host.style.width = '480px';
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ErrorState, {
        title: 'fillfree couldn’t reach Harbour AI',
        children: 'Check your internet connection, then try again.',
        code: createElement(ErrorCode, { error: { code: 'E210' }, step: 'ai' }),
        ...(withButton ? { action: { label: 'Try again', onPress: () => undefined } } : {}),
      }),
    );
  });
}

const left = (text: string, exact = true) =>
  page.getByText(text, { exact }).element().getBoundingClientRect().left;

it('puts the code under the state, in line with its words, and outside what’s announced', async () => {
  show(true);

  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent(
      'fillfree couldn’t reach Harbour AICheck your internet connection, then try again.Try again',
    );
  await expectReportIt('E210', 'ai');
  expect(left('Code E210', false)).toBe(left('fillfree couldn’t reach Harbour AI'));
  const button = page.getByRole('button', { name: 'Try again' }).element();
  const code = page.getByText('Code E210', { exact: false }).element();
  expect(code.getBoundingClientRect().top).toBeGreaterThan(button.getBoundingClientRect().bottom);
});

it('sits close under the words where there’s no button', async () => {
  show(false);

  await expect.element(page.getByText('Code E210', { exact: false })).toBeVisible();
  const words = page.getByText('Check your internet connection', { exact: false }).element();
  const code = page.getByText('Code E210', { exact: false }).element();
  const gap = code.getBoundingClientRect().top - words.getBoundingClientRect().bottom;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(10);
});

it('keeps a hyphen-joined word on one line, at every width', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(ErrorState, {
        title: 'Your sign-in to Harbour AI has ended',
        children: 'Sign in again from Settings, or switch to the browser’s built-in AI.',
      }),
    );
  });
  await expect.element(page.getByRole('alert')).toBeVisible();

  const split: string[] = [];
  for (let width = 140; width <= 480; width += 1) {
    host.style.width = `${String(width)}px`;
    split.push(...splitAtHyphens(host).map((word) => `${word} at ${String(width)}px`));
  }
  expect(split).toEqual([]);
});
