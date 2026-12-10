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
