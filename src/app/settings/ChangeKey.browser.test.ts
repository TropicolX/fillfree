import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { KEY_FIRST } from '../onboarding/connect-first';
import { ChangeKey, type KeyChange } from './ChangeKey';
import { expectReportIt } from '../../errors/report-it.fixture';

/*
 * Settings' "Change key" on its own, as a person uses it: a key pasted, tried in place of the one
 * the connection has, and kept only once the provider answers.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const connection = (id: string, kind: Connection['kind'], model: string): Connection => ({
  id,
  kind,
  model,
  capabilities: DEFAULT_CAPABILITIES[kind],
});

const NEW = 'key-for-a-test-not-real';

/**
 * The dialog, open for `changing`, over a stand-in for the AI layer's `changeKey`. It closes as
 * settings closes it, and what it was asked and what it said back are kept.
 */
function show(
  changing: Connection,
  {
    changeKey = () => Promise.resolve(),
    limit = 60_000,
    isMissing = false,
  }: Partial<KeyChange> & { limit?: number; isMissing?: boolean } = {},
) {
  const seen = {
    tried: [] as { key: string | undefined; signal: AbortSignal }[],
    changed: [] as [string, boolean][],
    closed: 0,
  };
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  const render = (isOpen: boolean) => {
    flushSync(() => {
      shown.render(
        createElement(ChangeKey, {
          connection: changing,
          isMissing,
          isOpen,
          changeKey: (asked: Connection, key: string | undefined, signal: AbortSignal) => {
            seen.tried.push({ key, signal });
            return changeKey(asked, key, signal);
          },
          limit,
          onChanged: (changed: Connection, kept: boolean) => {
            seen.changed.push([changed.id, kept]);
            render(false);
          },
          onClose: () => {
            seen.closed += 1;
            render(false);
          },
        }),
      );
    });
  };
  render(true);
  return seen;
}

const dialog = () => page.getByRole('dialog', { name: 'Change the key' });
const field = () => dialog().getByRole('textbox');
const keep = () => dialog().getByRole('button', { name: 'Test and keep it' });

describe('settings’ “Change key”', () => {
  it('takes a pasted key, hidden as it’s typed, and says it’s changed once the provider answers', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-sol'));

    await expect.element(dialog()).toMatchTextContent(/Your OpenAI key/);
    await expect.element(dialog()).toMatchTextContent(/The model gpt-sol/);
    await expect.element(field()).toHaveAccessibleName('Key');
    expect(field().element().getAttribute('type')).toBe('password');
    await expect.element(field()).toHaveFocus();
    // Pressed before there's a key, it tries nothing and says to paste one, on the field.
    await userEvent.click(keep());
    await expect.element(field()).toHaveAccessibleDescription(KEY_FIRST);
    await expect.element(field()).toHaveFocus();
    expect(seen.tried).toEqual([]);
    await userEvent.fill(field(), `  ${NEW} `);
    await expect.element(dialog().getByText(KEY_FIRST)).not.toBeInTheDocument();
    await userEvent.click(keep());

    await expect.element(dialog()).not.toBeInTheDocument();
    // As pasted, less the space round it.
    expect(seen.tried.map(({ key }) => key)).toEqual([NEW]);
    expect(seen.changed).toEqual([['openai', true]]);
  });

  it('says on the field when the provider refuses the key, and says nothing is changed', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      changeKey: () => Promise.reject(new ProviderError('auth', 'Incorrect API key.')),
    });
    await userEvent.fill(field(), NEW);
    await userEvent.click(keep());

    // The AI layer's words send them "to settings", which is where they are.
    await expect
      .element(field())
      .toHaveAccessibleDescription(
        'OpenAI didn’t accept the key. Check that the whole key was copied, then paste it again.',
      );
    // About what they typed: no code, and nothing to report.
    expect(dialog().getByRole('link', { name: 'Report it' }).elements()).toHaveLength(0);
    expect(seen.changed).toEqual([]);
    // What they typed is there to be put right, with the keyboard on it.
    await expect.element(field()).toHaveValue(NEW);
    await expect.element(field()).toHaveFocus();
    // Nor is it held to it: the same one can be tried again.
    await userEvent.click(keep());
    await expect.poll(() => seen.tried.map(({ key }) => key)).toEqual([NEW, NEW]);
    await expect.element(field()).toHaveAccessibleDescription(/didn’t accept/);
    // Typing again clears what the last try said.
    await userEvent.fill(field(), `${NEW}-again`);
    await expect.element(field()).not.toHaveAccessibleDescription(/didn’t accept/);
  });

  it('says what else went wrong under the field', async () => {
    show(connection('gemini', 'gemini', 'gemini-fixture'), {
      changeKey: () => Promise.reject(new ProviderError('overloaded', 'Busy')),
    });
    await userEvent.fill(field(), NEW);
    await userEvent.click(keep());

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent(
        'Gemini is busy right now. This is on Gemini’s side. Try again in a few minutes.',
      );
    await expectReportIt('E208', 'settings');
    // It’s said where it’s shown, once.
    await expect.element(dialog().getByRole('status')).toHaveTextContent('');
  });

  it('lets a server that may ask for no key be left with none', async () => {
    const seen = show(connection('compatible', 'compatible', 'llama-far'));

    await expect.element(field()).toHaveAccessibleName('Key, if it needs one');
    await expect.element(keep()).toBeEnabled();
    await userEvent.click(keep());

    await expect.element(dialog()).not.toBeInTheDocument();
    expect(seen.tried.map(({ key }) => key)).toEqual([undefined]);
    expect(seen.changed).toEqual([['compatible', false]]);
  });

  it('closing it stops a try under way, and a late answer says nothing', async () => {
    const answer = Promise.withResolvers<undefined>();
    // A stand-in that pays no heed to the signal, as the worst caller would.
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      changeKey: () => answer.promise,
    });
    await userEvent.fill(field(), NEW);
    await userEvent.click(keep());
    await expect.element(dialog().getByText('Try the new key')).toBeVisible();

    await userEvent.keyboard('{Escape}');
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(seen.tried[0]?.signal.aborted).toBe(true);
    answer.resolve(undefined);
    await answer.promise;
    await new Promise((settled) => setTimeout(settled, 0));
    expect(seen.changed).toEqual([]);
    expect(seen.closed).toBe(1);
  });

  it('follows the try where the field was, and brings it back as it was on “Stop”', async () => {
    const seen = show(connection('openai', 'openai', 'gpt-sol'), {
      changeKey: (_, __, signal) =>
        new Promise<undefined>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(signal.reason as Error);
          });
        }),
    });
    await userEvent.fill(field(), NEW);
    // By the keyboard, from the field.
    await userEvent.keyboard('{Enter}');
    await expect.element(dialog().getByRole('listitem')).toMatchTextContent(/^Try the new key/);
    await expect
      .element(dialog().getByRole('status'))
      .toHaveTextContent(
        'Try the new key. One small question to gpt-sol. Nothing changes until it answers.',
      );
    // One thing to do while it goes on, with the keyboard on it.
    await expect.element(dialog().getByRole('button')).toHaveTextContent('Stop');
    await expect.element(dialog().getByRole('button')).toHaveFocus();
    expect(field().elements()).toHaveLength(0);

    await userEvent.keyboard('{Enter}');
    await expect.element(field()).toHaveValue(NEW);
    await expect.element(field()).toHaveFocus();
    await expect.element(dialog().getByRole('status')).toHaveTextContent('Stopped.');
    expect(seen.tried[0]?.signal.aborted).toBe(true);
    expect([seen.changed, seen.closed]).toEqual([[], 0]);
    // Their own doing, so it’s no failure.
    await new Promise((settled) => setTimeout(settled, 0));
    expect(dialog().getByRole('alert').elements()).toHaveLength(0);
  });

  it.each([
    { kind: 'compatible', isMissing: false, key: '', step: 'Try it without a key' },
    { kind: 'openai', isMissing: true, key: NEW, step: 'Try the key' },
  ] as const)('calls the try what it is: “$step”', async ({ kind, isMissing, key, step }) => {
    show(connection(kind, kind, 'llama-far'), {
      changeKey: () => new Promise(() => undefined),
      isMissing,
    });
    const open = page.getByRole('dialog');
    await userEvent.fill(open.getByRole('textbox'), key);
    await userEvent.click(open.getByRole('button', { name: 'Test and keep it' }));
    await expect.element(open.getByText(step, { exact: true })).toBeVisible();
  });

  it('gives up on a provider that never answers, and says so', async () => {
    show(connection('anthropic', 'anthropic', 'claude-stand-in'), {
      changeKey: (_, __, signal) =>
        new Promise<undefined>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(signal.reason as Error);
          });
        }),
      limit: 50,
    });
    await userEvent.fill(field(), NEW);
    await userEvent.click(keep());

    await expect
      .element(dialog().getByRole('alert'))
      .toHaveTextContent('Anthropic didn’t answer within a minute. Try again in a moment.');
  });
});
