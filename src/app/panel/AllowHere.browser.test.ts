import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { AllowHere } from './AllowHere';

/* The panel beside a form on a site the person hasn't allowed fillfree on. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://careers.practice-studio.example/jobs/harbour-pilot/apply';

/** The ask's sentence. */
const ASK =
  'Once you allow careers.practice-studio.example, fillfree can read this form. You can take it back in Settings.';

/** The ask, with the browser's answer to each press given when the test says. */
function shown() {
  const asked: string[] = [];
  const answers: ((allowed: boolean) => void)[] = [];
  const fails: ((error: Error) => void)[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(AllowHere, {
        address: ADDRESS,
        onAllow: (address) => {
          asked.push(address);
          return new Promise<boolean>((answer, fail) => {
            answers.push(answer);
            fails.push(fail);
          });
        },
      }),
    );
  });
  return { asked, answers, fails };
}

describe('the panel’s ask beside a form on a site not allowed yet', () => {
  it('names the site, and asks the browser for it at the press', async () => {
    const { asked } = shown();

    await expect.element(page.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await expect.element(page.getByText(ASK)).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    expect(asked).toEqual([ADDRESS]);
  });

  it('says where it stands in its title and sentence after a no; the button stays', async () => {
    const { asked, answers } = shown();
    // The sentence is a live status from the first, so the no that changes it is heard.
    const sentence = page.getByRole('status').element();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    answers[0]?.(false);

    await expect
      .element(page.getByRole('heading', { name: 'fillfree isn’t allowed here.' }))
      .toBeVisible();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'You didn’t allow careers.practice-studio.example, so fillfree hasn’t read this form. To fill it, try again and say yes when your browser asks.',
      );
    expect(page.getByRole('status').element()).toBe(sentence);
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));
    expect(asked).toEqual([ADDRESS, ADDRESS]);
    // Asked again, the no stays said while the browser asks; a yes is the ask's again.
    await expect
      .element(page.getByRole('heading', { name: 'fillfree isn’t allowed here.' }))
      .toBeVisible();
    answers[1]?.(true);
    await expect.element(page.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await expect.element(page.getByRole('status')).toHaveTextContent(ASK);
  });

  it('says the browser couldn’t be asked where its ask fails, not that they said no, and logs why', async () => {
    const lines: [LogLevel, string, unknown[]][] = [];
    const restore = setLogSink((level, message, details) => lines.push([level, message, details]));
    try {
      const { fails } = shown();
      await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

      fails[0]?.(new Error('permissions.request may only be called from a user gesture.'));

      await expect
        .element(page.getByRole('status').filter({ hasText: 'couldn’t ask' }))
        .toHaveTextContent('fillfree couldn’t ask your browser about this site. Try again.');
      // Not a no of theirs: the title and the sentence are the ask's.
      await expect
        .element(page.getByRole('heading', { name: 'allow fillfree here.' }))
        .toBeVisible();
      await expect
        .element(page.getByRole('status').filter({ hasText: 'once you allow' }))
        .toBeVisible();
      // On the brand ground, in its lower case.
      await expect.element(page.getByRole('region')).toMatchTextContent(/Code E315 · Report it/);
      await expect
        .element(page.getByRole('link', { name: 'Report it' }))
        .toHaveAttribute('href', '#/report?code=E315&step=form');
      expect(lines).toEqual([
        [
          'warn',
          'Side panel: the browser’s ask to allow a site failed',
          [
            expect.objectContaining({
              message: 'permissions.request may only be called from a user gesture.',
            }),
          ],
        ],
      ]);
      await expect.element(page.getByRole('button', { name: 'Allow this site' })).toBeVisible();
    } finally {
      restore();
    }
  });

  it('says nothing more where the browser’s answer is yes', async () => {
    const { answers } = shown();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    answers[0]?.(true);
    await Promise.resolve();

    await expect.element(page.getByRole('heading', { name: 'allow fillfree here.' })).toBeVisible();
    await expect.element(page.getByRole('status')).toHaveTextContent(ASK);
  });
});
