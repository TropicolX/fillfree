import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { NoAiWarning } from './NoAiWarning';
import type { NoAiHere } from './seen';

/* The warning where an employer asks for no AI, on its own, for a made-up employer (SPEC 2.4). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const SAID = 'Please do not use AI tools to write your answers.';

function show(noAi: NoAiHere) {
  const host = document.createElement('div');
  host.style.width = '320px';
  document.body.append(host);
  root = createRoot(host);
  // At once, with its effects run, so a look at the keyboard after it sees where they left it.
  flushSync(() => {
    root?.render(createElement(NoAiWarning, { noAi, onChoose: vi.fn(), onChange: vi.fn() }));
  });
}

describe('the warning where an employer asks for no AI', () => {
  it('takes no keyboard as it shows, block or line: only a press moves it', async () => {
    show({ said: SAID, company: 'Harbour Ferries' });
    const heading = page.getByRole('heading', { name: 'Harbour Ferries asks you not to use AI' });
    await expect.element(heading).toBeVisible();
    await expect.element(heading).not.toHaveFocus();

    root?.unmount();
    document.body.replaceChildren();
    show({ said: SAID, company: 'Harbour Ferries', chose: 'their-ai' });
    const line = page.getByText(
      'Harbour Ferries asks you not to use AI. You chose to use yours here.',
    );
    await expect.element(line).toBeVisible();
    await expect.element(line).not.toHaveFocus();
  });
});
