import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { useBoardFiles } from './use-board-files';

/* What a page says while the job board's files are on their way, or can't be had. */

function Waits({ ask, without }: { ask: () => Promise<boolean>; without: string }) {
  const { files, again } = useBoardFiles(ask, without, () => {
    told.push(without);
  });
  return createElement('button', { onClick: again }, files ?? 'all here');
}

let root: Root;
/** What it was without each time it told of an answer. */
let told: string[];
/** Each time the files were asked for, to answer. */
let answers: ((came: boolean) => void)[];
const ask = () =>
  new Promise<boolean>((resolve) => {
    answers.push(resolve);
  });
beforeEach(() => {
  answers = [];
  told = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  document.body.innerHTML = '';
});

it('waits for what isn’t here, says where it can’t be had, and asks again', async () => {
  const show = (without: string) => {
    root.render(createElement(Waits, { ask, without }));
  };
  const says = (words: string) =>
    expect.element(page.getByRole('button', { name: words, exact: true })).toBeVisible();
  show('');
  await says('all here');
  expect(answers).toHaveLength(0);

  show('SE');
  await says('coming');
  await expect.poll(() => answers.length).toBe(1);
  expect(told).toEqual([]);
  answers[0]?.(false);
  await says('failed');
  expect(told).toEqual(['SE']);
  await page.getByRole('button').click();
  await says('coming');
  await expect.poll(() => answers.length).toBe(2);
  // It came: still waiting until the page has it, as it's read a moment later.
  answers[1]?.(true);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await says('coming');
  expect(told).toEqual(['SE', 'SE']);
  show('');
  await says('all here');
});
