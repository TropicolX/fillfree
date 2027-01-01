import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { expectReportIt } from '../../errors/report-it.fixture';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { HowAnswered } from '../onboarding/answer-once-questions';
import { SavedAnswersSetting } from './SavedAnswersSetting';

/* Settings' "Saved answers" on its own, over a stand-in count of them. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = '/onboarding.html?from=settings#/answers';

/** The section where the questions stand like this, or where that can't be read. */
function show(standing: HowAnswered | Error) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SavedAnswersSetting, {
        standing: () =>
          standing instanceof Error ? Promise.reject(standing) : Promise.resolve(standing),
        address: ADDRESS,
      }),
    );
  });
  return page.getByRole('region', { name: 'Saved answers' });
}

describe('Settings’ saved answers', () => {
  it.each([
    [{ answered: 0, later: 0, of: 13 }, 'None of 13 answered yet', 'Answer them'],
    [{ answered: 3, later: 0, of: 13 }, '3 of 13 answered', 'Answer the rest'],
    [
      { answered: 0, later: 2, of: 13 },
      'None of 13 answered yet, 2 left for a form to ask',
      'Answer the rest',
    ],
    [
      { answered: 11, later: 2, of: 13 },
      '11 of 13 answered, 2 left for a form to ask',
      'See and change them',
    ],
    [{ answered: 13, later: 0, of: 13 }, 'All 13 answered', 'See and change them'],
  ])('says how %o stand, and what’s to do about it', async (standing, words, button) => {
    const section = show(standing);

    await expect.element(section.getByText(words, { exact: true })).toBeVisible();
    await expect.element(section.getByRole('link')).toHaveAccessibleName(button);
    await expect.element(section.getByRole('link')).toHaveAttribute('href', ADDRESS);
  });

  it('says no count where it can’t be read, and still opens them', async () => {
    const section = show(new Error('The store can’t be read.'));

    await expect
      .element(section.getByRole('link', { name: 'See and change them' }))
      .toHaveAttribute('href', ADDRESS);
    expect(section.element().textContent).not.toContain('answered');
    await expect
      .element(section.getByText('fillfree couldn’t count your saved answers.'))
      .toBeVisible();
    await expectReportIt('E710', 'settings');
  });
});
