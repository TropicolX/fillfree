import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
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
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(AllowHere, {
        address: ADDRESS,
        onAllow: (address) => {
          asked.push(address);
          return new Promise<boolean>((answer) => answers.push(answer));
        },
      }),
    );
  });
  return { asked, answers };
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

  it('says so under the button where the browser’s answer is no, and the button stays', async () => {
    const { asked, answers } = shown();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    answers[0]?.(false);

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('fillfree didn’t read careers.practice-studio.example.');
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));
    expect(asked).toEqual([ADDRESS, ADDRESS]);
    // Asked again, the last no is gone until the browser answers.
    await expect.element(page.getByRole('status')).not.toBeInTheDocument();
  });

  it('says nothing more where the browser’s answer is yes', async () => {
    const { answers } = shown();
    await userEvent.click(page.getByRole('button', { name: 'Allow this site' }));

    answers[0]?.(true);
    await Promise.resolve();

    await expect.element(page.getByRole('status')).not.toBeInTheDocument();
  });
});
