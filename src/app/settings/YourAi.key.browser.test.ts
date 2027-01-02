import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ProviderError } from '../../ai/errors';
import { connection, show, unmount } from './your-ai.fixture';

/* "Change key" on a connection's row in settings' "Your AI"; the dialog has tests of its own. */

afterEach(unmount);

const rows = () => page.getByRole('listitem');
const changeKey = (row = rows().first()) => row.getByRole('button', { name: 'Change key' });

describe('settings’ “Change key”, from a connection’s row', () => {
  it('opens for that connection, and a key kept is said, with the old test’s words gone', async () => {
    const pasted: (string | undefined)[] = [];
    show([connection('openai', 'openai', 'gpt-sol')], undefined, {
      changeKey: (_, key) => {
        pasted.push(key);
        return Promise.resolve();
      },
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect.element(rows().first()).toMatchTextContent(/It answered/);

    // Named for whose key it is.
    await expect.element(changeKey()).toHaveAccessibleDescription('Your OpenAI key');
    await userEvent.click(changeKey());
    const dialog = page.getByRole('dialog', { name: 'Change the key' });
    await userEvent.fill(dialog.getByRole('textbox'), 'key-for-a-test-not-real');
    await userEvent.click(dialog.getByRole('button', { name: 'Test and keep it' }));

    await expect.element(dialog).not.toBeInTheDocument();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your OpenAI key: Changed. The new key works.');
    await expect.element(rows().first()).toMatchTextContent(/Changed\. The new key works\.$/);
    expect(pasted).toEqual(['key-for-a-test-not-real']);
    // What the test said was about the key before.
    expect(rows().first().element().textContent).not.toContain('It answered');
  });

  it('says a server left with no key sends none now', async () => {
    show([connection('compatible', 'compatible', 'llama-far')]);
    await userEvent.click(changeKey());
    const dialog = page.getByRole('dialog', { name: 'Change the key' });
    await userEvent.click(dialog.getByRole('button', { name: 'Test and keep it' }));

    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your endpoint: Changed. It works without a key.');
    await expect.element(rows().first()).toMatchTextContent(/Changed\. It works without a key\.$/);
  });

  it('is offered only where a key was pasted', async () => {
    show([
      connection('gemini', 'gemini', 'gemini-fixture'),
      connection('local', 'local', 'llama-local'),
      connection('ollama', 'ollama', 'llama-local'),
      connection('chatgpt', 'chatgpt', 'gpt-sol'),
      // Its key was signed in for with "Connect with OpenRouter", not pasted.
      connection('openrouter-free', 'openrouter', 'lark/eight:free'),
      connection('chrome-ai', 'chrome-ai', 'gemini-nano'),
    ]);
    await expect.element(rows().nth(5)).toBeVisible();
    const offered = rows()
      .all()
      .map((row) => changeKey(row).all().length);
    expect(offered).toEqual([1, 1, 0, 0, 0, 0]);
  });

  it('when a test finds the key refused, says where to paste it again', async () => {
    show([connection('openai', 'openai', 'gpt-sol')], undefined, {
      test: () => Promise.reject(new ProviderError('auth', 'Incorrect API key.')),
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /OpenAI didn’t accept the key\. Check that the whole key was copied, then paste it again with “Change key”\.E203 · Report it$/,
      );
  });

  it('when the free connection’s key is refused, says to connect it again: there’s none to paste', async () => {
    show([connection('openrouter-free', 'openrouter', 'lark/eight:free')], undefined, {
      test: () => Promise.reject(new ProviderError('auth', 'User not found.')),
    });
    await userEvent.click(rows().first().getByRole('button', { name: 'Test it' }));
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /OpenRouter didn’t accept the key\. Remove it, then connect OpenRouter again with “Connect another AI”\.E203 · Report it$/,
      );
  });
});
