import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ProviderError } from '../../ai/errors';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { connection, show, unmount } from './your-ai.fixture';

/* The rows in settings' "Your AI" whose key or sign-in isn't here, as after a restore. */

afterEach(unmount);

const PLAN = connection('chatgpt', 'chatgpt', 'gpt-sol');
const GEMINI = connection('gemini', 'gemini', 'gemini-fixture');
const OLLAMA = connection('ollama', 'ollama', 'llama-local');

const rows = () => page.getByRole('listitem');
const button = (name: string, row = rows().first()) => row.getByRole('button', { name });
const buttons = (row = rows().first()) =>
  row
    .getByRole('button')
    .all()
    .map((each) => each.element().textContent);
const paint = (name: string, row = rows().first()) =>
  getComputedStyle(button(name, row).element()).backgroundColor;

describe('a signed-out AI in settings’ “Your AI”', () => {
  it('says so by its name, with what it needs, and has only the way back and “Remove”', async () => {
    const { asked } = show([PLAN], undefined, { signedOut: ['chatgpt'] });
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan Signed outSign in again and fillfree can use it\./);
    expect(buttons()).toEqual(['Remove', 'Sign in again']);
    await expect.element(page.getByText('In use')).not.toBeInTheDocument();
    // The section says what that means for them, in place of checking that it works.
    await expect
      .element(page.getByText(/^fillfree uses one AI for what only words can answer/))
      .toMatchTextContent(/Yours is signed out, so it asks you instead\.$/);

    await expect.element(button('Sign in again')).toHaveAccessibleDescription('Your ChatGPT plan');
    await userEvent.click(button('Sign in again'));
    expect(asked.toConnect).toBe(1);
  });

  it('asks the free OpenRouter one to sign in again too, as its key was never pasted', async () => {
    show([connection(FREE_CONNECTION_ID, 'openrouter', 'lark/eight:free')], undefined, {
      signedOut: [FREE_CONNECTION_ID],
    });
    await expect.element(button('Sign in again')).toBeVisible();
  });

  it('asks for a key again, and once that works the row is back, in use, with the keyboard on it', async () => {
    const pasted: (string | undefined)[] = [];
    show([GEMINI], undefined, {
      signedOut: ['gemini'],
      changeKey: (_, key) => {
        pasted.push(key);
        return Promise.resolve();
      },
    });
    await expect
      .element(rows().first())
      .toMatchTextContent(/Paste its key again and fillfree can use it\./);
    await userEvent.click(button('Paste its key'));
    const dialog = page.getByRole('dialog', { name: 'Paste its key' });
    await userEvent.fill(dialog.getByRole('textbox'), 'key-for-a-test-not-real');
    await userEvent.click(dialog.getByRole('button', { name: 'Test and keep it' }));

    await expect.element(page.getByText('In use')).toBeVisible();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your Gemini key is connected again.');
    expect(pasted).toEqual(['key-for-a-test-not-real']);
    expect(buttons()).toEqual(['Change', 'Test it', 'Change key', 'Remove']);
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(page.getByText('Your Gemini key', { exact: true })).toHaveFocus();
    // Its next key is a change of one that's here.
    await userEvent.click(button('Change key'));
    await expect.element(page.getByRole('dialog', { name: 'Change the key' })).toBeVisible();
  });

  it('leads with the first where none can be used, and with neither where another is in use', async () => {
    show([PLAN, GEMINI], undefined, { signedOut: ['chatgpt', 'gemini'] });
    await expect.element(button('Paste its key', rows().nth(1))).toBeVisible();
    await expect
      .element(page.getByText(/^fillfree uses one AI/))
      .toMatchTextContent(/Yours are signed out, so it asks you instead\.$/);
    const [leads, follows] = [paint('Sign in again'), paint('Paste its key', rows().nth(1))];
    expect(leads).not.toBe(follows);
    unmount();

    show([PLAN, OLLAMA], 'chatgpt', { signedOut: ['chatgpt'] });
    await expect.element(rows().nth(1)).toMatchTextContent(/In use/);
    await expect
      .element(page.getByText(/^fillfree uses one AI/))
      .toMatchTextContent(/Check that it works, or choose another\.$/);
    expect(paint('Sign in again')).toBe(follows);
  });

  it('turns to it where a test finds the session over, with the keyboard still on its row', async () => {
    let over = (): void => undefined;
    const { end } = show([PLAN], undefined, {
      test: () => {
        over();
        return Promise.reject(new ProviderError('auth', 'The session has ended.'));
      },
    });
    over = () => {
      end('chatgpt');
    };
    await userEvent.click(button('Test it'));
    await expect.element(button('Sign in again')).toBeVisible();
    await expect.element(page.getByText('Your ChatGPT plan', { exact: true })).toHaveFocus();
  });

  it('leaves the keyboard where it is as a test fails, away from its row or with it still signed in', async () => {
    let fail = (): void => undefined;
    const { end } = show([PLAN, OLLAMA], 'chatgpt', {
      test: () =>
        new Promise((_, reject) => {
          fail = () => {
            reject(new ProviderError('auth', 'The session has ended.'));
          };
        }),
    });
    await userEvent.click(button('Test it'));
    fail();
    await expect.element(rows().first()).not.toMatchTextContent(/Testing…/);
    await expect.element(button('Test it')).toHaveFocus();

    await userEvent.click(button('Test it'));
    button('Test it', rows().nth(1)).element().focus();
    end('chatgpt');
    fail();
    await expect.element(button('Sign in again')).toBeVisible();
    // The keyboard would be moved just after the row has turned.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await expect.element(button('Test it', rows().nth(1))).toHaveFocus();
  });

  it('isn’t what fillfree goes over to as the one in use is removed', async () => {
    show([PLAN, GEMINI], 'gemini', { signedOut: ['chatgpt'] });
    await userEvent.click(button('Remove', rows().nth(1)));
    await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Remove' }));
    await expect.element(page.getByRole('status')).toHaveTextContent('Your Gemini key is removed.');
  });

  it('is removed with the one in use still in use, where the list can’t be read again', async () => {
    show([PLAN, GEMINI, OLLAMA], 'ollama', { signedOut: ['chatgpt'], reads: 1 });
    await userEvent.click(button('Remove'));
    await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Remove' }));
    await expect.poll(() => rows().all().length).toBe(2);
    await expect.element(rows().nth(1)).toMatchTextContent(/In use/);
    await expect.element(rows().first()).not.toMatchTextContent(/In use/);

    await userEvent.click(button('Remove', rows().nth(1)));
    await userEvent.click(page.getByRole('dialog').getByRole('button', { name: 'Remove' }));
    await expect.poll(() => rows().all().length).toBe(1);
    await expect.element(rows().first()).toMatchTextContent(/In use/);
  });

  it('is removed, not signed out of, and never named as what fillfree will use instead', async () => {
    const { removed } = show([PLAN, GEMINI], 'gemini', { signedOut: ['chatgpt'] });
    await userEvent.click(button('Remove', rows().nth(1)));
    const asked = page.getByRole('dialog', { name: 'Remove this AI?' });
    await expect.element(asked).toMatchTextContent(/With no AI connected/);
    await userEvent.click(asked.getByRole('button', { name: 'Cancel' }));
    await expect.element(asked).not.toBeInTheDocument();

    await userEvent.click(button('Remove'));
    await userEvent.click(asked.getByRole('button', { name: 'Remove' }));
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your ChatGPT plan is removed.');
    expect(removed).toEqual([PLAN]);
    expect(rows().all()).toHaveLength(1);
  });
});
