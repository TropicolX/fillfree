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
    await expect
      .element(
        page.getByText(
          'fillfree can read this form once you allow careers.practice-studio.example. You can take it back in Settings.',
        ),
      )
      .toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    expect(asked).toEqual([ADDRESS]);
  });

  it('says why nothing was read where the browser’s answer is no, and how to read it; the button stays', async () => {
    const { asked, answers } = shown();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    answers[0]?.(false);

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'You didn’t allow this site, so fillfree hasn’t read this form. To fill it, try again and say yes when your browser asks.',
      );
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));
    expect(asked).toEqual([ADDRESS, ADDRESS]);
    // Asked again, the last no is gone until the browser answers.
    await expect.element(page.getByRole('status')).not.toBeInTheDocument();
  });

  it('says the browser couldn’t be asked where its ask fails, not that they said no, and logs why', async () => {
    const lines: [LogLevel, string, unknown[]][] = [];
    const restore = setLogSink((level, message, details) => lines.push([level, message, details]));
    try {
      const { fails } = shown();
      await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

      fails[0]?.(new Error('permissions.request may only be called from a user gesture.'));

      await expect
        .element(page.getByRole('status'))
        .toHaveTextContent('fillfree couldn’t ask your browser about this site. Try again.');
      // On the brand ground, in its lower case.
      await expect.element(page.getByRole('region')).toMatchTextContent(/code E315 · report it/);
      await expect
        .element(page.getByRole('link', { name: 'report it' }))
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

    await expect.element(page.getByRole('status')).not.toBeInTheDocument();
  });
});
