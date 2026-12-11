import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SavedAnswersSetting } from './SavedAnswersSetting';

/* Settings' "Saved answers" on its own, over a stand-in count. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = '/onboarding.html?from=settings#/answers';

/** The section over this many questions still open, or a count that can't be read. */
function show(open: number | Error) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SavedAnswersSetting, {
        stillOpen: () => (open instanceof Error ? Promise.reject(open) : Promise.resolve(open)),
        address: ADDRESS,
      }),
    );
  });
  return page.getByRole('region', { name: 'Saved answers' });
}

const LINE = 'The questions fillfree never guesses, as you answered them on “answer once”.';

describe('Settings’ saved answers', () => {
  it('says how many are not answered yet, and opens “answer once” from settings', async () => {
    const section = show(3);

    await expect.element(section.getByText(`${LINE} 3 not answered yet.`)).toBeVisible();
    await expect
      .element(section.getByRole('link', { name: 'See and change them' }))
      .toHaveAttribute('href', ADDRESS);
  });

  it('says no count where every one is answered or left, or the count can’t be read', async () => {
    for (const open of [0, new Error('The store can’t be read.')]) {
      const section = show(open);
      await expect.element(section.getByText(LINE, { exact: true })).toBeVisible();
      await expect
        .element(section.getByRole('link', { name: 'See and change them' }))
        .toBeVisible();
      root?.unmount();
      document.body.replaceChildren();
    }
  });
});
