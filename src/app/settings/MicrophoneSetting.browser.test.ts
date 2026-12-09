import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Microphone, MicrophoneState } from '../../speech/microphone';
import { MicrophoneSetting } from './MicrophoneSetting';

/* Settings' "Microphone", with a stand-in for the browser's answer. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show(now: MicrophoneState, answers: MicrophoneState = 'granted', opened = false) {
  const asked: true[] = [];
  let heard: (state: MicrophoneState) => void = () => undefined;
  const microphone: Microphone = {
    state: () => Promise.resolve(now),
    allow: () => {
      asked.push(true);
      return Promise.resolve(answers);
    },
    watch: (onChange) => {
      heard = onChange;
      return () => undefined;
    },
  };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(createElement(MicrophoneSetting, { microphone, opened }));
  return {
    asked,
    change: (state: MicrophoneState) => {
      heard(state);
    },
  };
}

const allow = () => page.getByRole('button', { name: 'Allow the microphone' });

describe('settings’ microphone', () => {
  it('asks for it on a press, and says it’s allowed', async () => {
    const { asked } = show('prompt');

    await expect
      .element(
        page.getByText('For saying your answers out loud on the side panel’s cards.', {
          exact: false,
        }),
      )
      .toBeVisible();
    await userEvent.click(allow());

    expect(asked).toEqual([true]);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Allowed. “Say it” works on the side panel’s cards.');
    await expect.element(allow()).not.toBeInTheDocument();
  });

  it('says how to unblock it, where the browser blocks it', async () => {
    show('denied');

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Your browser blocks the microphone for fillfree. Allow it in your browser’s settings for fillfree, then come back.',
      );
    await expect.element(allow()).not.toBeInTheDocument();
  });

  it('says so where the press got no answer, and can ask again', async () => {
    show('unknown', 'unknown');

    await userEvent.click(allow());

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('No microphone answered. Check one is connected, then try again.');
    await expect.element(allow()).toBeEnabled();
  });

  it('drops “no answer” once the browser’s settings answer', async () => {
    const { change } = show('unknown', 'unknown');
    await userEvent.click(allow());
    await expect.element(page.getByRole('alert')).toBeVisible();

    change('granted');

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Allowed. “Say it” works on the side panel’s cards.');
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    // Reset to unasked in the browser's settings: the old "no answer" doesn't come back.
    change('prompt');
    await expect.element(allow()).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('takes the keyboard where the page was opened for it, from the side panel', async () => {
    show('prompt', 'granted', true);

    await expect.element(page.getByRole('heading', { name: 'Microphone' })).toHaveFocus();
  });

  it('follows the browser’s settings as they change', async () => {
    const { change } = show('granted');
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Allowed. “Say it” works on the side panel’s cards.');

    change('denied');

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent(
        'Your browser blocks the microphone for fillfree. Allow it in your browser’s settings for fillfree, then come back.',
      );
  });
});
