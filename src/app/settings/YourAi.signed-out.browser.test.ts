import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ProviderError } from '../../ai/errors';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import type { Connection } from '../../ai/connection';
import type { Outcome, SignIn } from '../ai-sign-in/use-sign-in';
import { connection, show, unmount } from './your-ai.fixture';

/* The rows in settings' "Your AI" whose key or sign-in isn't here, as after a restore. */

afterEach(async () => {
  unmount();
  await page.viewport(414, 896);
});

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

/** A sign-in the test takes from step to step, on a company's page that isn't there. */
function led() {
  const at: {
    check: () => void;
    finish: (connection: Connection) => Promise<void>;
    fail: (outcome: Outcome) => void;
  } = { check: () => undefined, finish: () => Promise.resolve(), fail: () => undefined };
  let outcome: Outcome | undefined;
  const signIn: SignIn = {
    signingIn: 'Finish signing in on OpenAI’s page.',
    connect: ({ connections, signal, onChecking }) =>
      new Promise((resolve, reject) => {
        const end = (why?: Outcome) => {
          outcome = why;
          reject(new Error('The sign-in ended.'));
        };
        signal.addEventListener('abort', () => {
          end();
        });
        at.check = () => {
          onChecking('Signed in as ada@example.com. Checking your plan’s models.');
        };
        at.finish = async (connection) => {
          await connections.save(connection);
          resolve(connection);
        };
        at.fail = end;
      }),
    outcomeOf: () => outcome,
  };
  return { at, signIn };
}
const CHATGPT = 'Continue with ChatGPT';
const name = (words: string) => page.getByText(words, { exact: true });
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

describe('a signed-out AI in settings’ “Your AI”', () => {
  it('says so by its name, with what it needs, and has only the way back and “Remove”', async () => {
    show([PLAN], undefined, { signedOut: ['chatgpt'] });
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan Signed outSign in again and fillfree can use it\./);
    expect(buttons()).toEqual(['Remove', CHATGPT]);
    await expect.element(page.getByText('In use')).not.toBeInTheDocument();
    // The section says what that means for them, in place of checking that it works.
    await expect
      .element(page.getByText(/^fillfree uses one AI for what only words can answer/))
      .toMatchTextContent(/Yours is signed out, so it asks you instead\.$/);

    await expect.element(button(CHATGPT)).toHaveAccessibleDescription('Your ChatGPT plan');
  });

  it('is signed in to again from its row, which says how far it is, and is back in use', async () => {
    const { at, signIn } = led();
    await page.viewport(1280, 900);
    const { asked } = show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await expect.element(button(CHATGPT)).toBeVisible();
    const height = () => rows().first().element().getBoundingClientRect().height;
    const before = height();
    await userEvent.click(button(CHATGPT));
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan Signed outFinish signing in on OpenAI’s page\.Stop$/);
    await expect.element(button('Stop')).toHaveFocus();
    await expect.element(button('Stop')).toHaveAccessibleDescription('Your ChatGPT plan');
    expect(height()).toBe(before);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Finish signing in on OpenAI’s page.');

    // Signed in: there's nothing to stop now, and it isn't signed out.
    at.check();
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /^Your ChatGPT plan Signed in as ada@example\.com\. Checking your plan’s models\.$/,
      );
    await expect.element(name('Your ChatGPT plan')).toHaveFocus();
    expect(height()).toBe(before);

    await at.finish({ ...PLAN, model: 'gpt-luna' });
    await expect.element(page.getByText('In use')).toBeVisible();
    await expect.element(rows().first()).toMatchTextContent(/The model gpt-luna/);
    expect(buttons()).toEqual(['Change', 'Test it', 'Sign out']);
    expect(height()).toBe(before);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your ChatGPT plan is connected again.');
    await expect.element(name('Your ChatGPT plan')).toHaveFocus();
    expect(asked.toConnect).toBe(0);
  });

  it('doesn’t ask to sign in once more while the list is read again', async () => {
    const { at, signIn } = led();
    let read = (): void => undefined;
    const readAgain = () =>
      new Promise<void>((resolve) => {
        read = resolve;
      });
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn, readAgain });
    await userEvent.click(button(CHATGPT));
    at.check();
    await at.finish(PLAN);
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan Connected again\.$/);
    expect(buttons()).toEqual([]);
    read();
    await expect.element(page.getByText('In use')).toBeVisible();
  });

  it('is in use though the list can’t be read again, where nothing else was', async () => {
    const { at, signIn } = led();
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn, reads: 1 });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    await at.finish(PLAN);
    await expect.element(page.getByText('In use')).toBeVisible();
  });

  it('leaves the keyboard where they’ve gone meanwhile', async () => {
    const { at, signIn } = led();
    show([PLAN, OLLAMA], 'ollama', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    const elsewhere = button('Test it', rows().nth(1));
    elsewhere.element().focus();
    at.check();
    await expect.element(rows().first()).toMatchTextContent(/Checking your plan’s models/);
    await settled();
    await expect.element(elsewhere).toHaveFocus();
    await at.finish(PLAN);
    await expect.element(button('Use this one')).toBeVisible();
    await settled();
    await expect.element(elsewhere).toHaveFocus();
  });

  it('says under its row why a try didn’t connect, till the next one', async () => {
    const { at, signIn } = led();
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    at.fail({
      words: 'You’ve reached your ChatGPT usage limit.',
      code: 'E999',
      link: { label: 'Manage usage', href: 'https://example.com/usage' },
    });
    await expect.element(button(CHATGPT)).toHaveFocus();
    await expect.element(rows().first()).toMatchTextContent(/Signed out/);
    const why = page.getByRole('paragraph').filter({ hasText: 'reached your ChatGPT usage limit' });
    await expect.element(why).toMatchTextContent(/limit\. Manage usage$/);
    await expect
      .element(page.getByRole('link', { name: 'Manage usage' }))
      .toHaveAttribute('href', 'https://example.com/usage');
    await expect.element(page.getByText(/^Code E999/)).toBeVisible();
    const failed = getComputedStyle(why.element()).color;

    await userEvent.click(button(CHATGPT));
    await expect.element(why).not.toBeInTheDocument();
    // Their own no isn't an error, and has no code.
    at.fail({ words: 'Nothing was connected.', quiet: true });
    const quiet = page.getByRole('paragraph').filter({ hasText: /^Nothing was connected\.$/ });
    await expect.element(quiet.first()).toBeVisible();
    expect(getComputedStyle(quiet.first().element()).color).not.toBe(failed);
    await expect.element(page.getByText(/^Code E999/)).not.toBeInTheDocument();
  });

  it('is one that works, saying why, where they’re signed in and then no model answers', async () => {
    const { at, signIn } = led();
    let read = (): void => undefined;
    const readAgain = () =>
      new Promise<void>((resolve) => {
        read = resolve;
      });
    const { begin } = show([PLAN], undefined, { signedOut: ['chatgpt'], signIn, readAgain });
    await userEvent.click(button(CHATGPT));
    begin('chatgpt');
    at.check();
    at.fail({
      words: 'You’ve reached your ChatGPT usage limit.',
      code: 'E999',
      link: { label: 'Manage usage', href: 'https://example.com/usage' },
    });
    // It isn't signed out in between, nor says why twice.
    await settled();
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan Signed in as .* Checking your plan’s models\.$/);
    read();
    await expect.element(page.getByText('In use')).toBeVisible();
    expect(buttons()).toEqual(['Change', 'Test it', 'Sign out']);
    await expect.element(rows().first()).not.toMatchTextContent(/Signed out/);
    const why = page.getByRole('paragraph').filter({ hasText: 'reached your ChatGPT usage limit' });
    await expect.element(why).toMatchTextContent(/limit\. Manage usage$/);
    await expect.element(page.getByRole('link', { name: 'Manage usage' })).toBeVisible();
    await expect.element(page.getByText(/^Code E999/)).toBeVisible();
    await expect.element(name('Your ChatGPT plan')).toHaveFocus();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('You’ve reached your ChatGPT usage limit.');
  });

  it('says why no model answered though its row had turned meanwhile', async () => {
    const { at, signIn } = led();
    const { begin } = show([PLAN, GEMINI, OLLAMA], 'gemini', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    begin('chatgpt');
    at.check();
    await userEvent.click(button('Use this one', rows().nth(2)));
    await expect.element(button('Test it')).toBeVisible();
    at.fail({ words: 'OpenAI didn’t answer.' });
    await expect
      .element(page.getByRole('paragraph').filter({ hasText: 'OpenAI didn’t answer.' }).first())
      .toBeVisible();
    await expect.element(rows().first()).toMatchTextContent(/OpenAI didn’t answer\.$/);
    // The keyboard is on the one they chose, and stays.
    await settled();
    await expect.element(name('Ollama')).toHaveFocus();
  });

  it('works with nothing said under it where they press “Stop” just as they’re signed in', async () => {
    const { signIn } = led();
    const { begin, end } = show([PLAN], undefined, {
      signIn,
      test: () => Promise.reject(new ProviderError('auth', 'The session has ended.')),
    });
    end('chatgpt');
    await userEvent.click(button('Test it'));
    await userEvent.click(button(CHATGPT));
    begin('chatgpt');
    await userEvent.click(button('Stop'));
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT planThe model gpt-sol ChangeTest itSign outIn use$/);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Your ChatGPT plan is connected again.');
  });

  it('leaves the keyboard where they’ve gone as a try fails', async () => {
    const { at, signIn } = led();
    show([PLAN, OLLAMA], 'ollama', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    const elsewhere = button('Test it', rows().nth(1));
    elsewhere.element().focus();
    at.fail({ words: 'OpenAI didn’t answer.' });
    await expect.element(button(CHATGPT)).toBeVisible();
    await settled();
    await expect.element(elsewhere).toHaveFocus();

    // And comes back to the button from its row's name, where it waited for the models.
    await userEvent.click(button(CHATGPT));
    at.check();
    await expect.element(name('Your ChatGPT plan')).toHaveFocus();
    at.fail({ words: 'OpenAI didn’t answer.' });
    await expect.element(button(CHATGPT)).toHaveFocus();
  });

  it('says why under it as it is, where the list can’t be read again', async () => {
    const { at, signIn } = led();
    const { begin } = show([PLAN], undefined, { signedOut: ['chatgpt'], signIn, reads: 1 });
    await userEvent.click(button(CHATGPT));
    begin('chatgpt');
    at.fail({ words: 'OpenAI didn’t answer.' });
    await expect.element(button(CHATGPT)).toHaveFocus();
    await expect.element(rows().first()).toMatchTextContent(/OpenAI didn’t answer\.$/);
  });

  it('is as it was once they press “Stop”', async () => {
    const { signIn } = led();
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await userEvent.click(button('Stop'));
    await expect.element(button(CHATGPT)).toHaveFocus();
    expect(buttons()).toEqual(['Remove', CHATGPT]);
    await expect
      .element(rows().first())
      .toMatchTextContent(/Sign in again and fillfree can use it\./);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Stopped. Nothing was connected.');
  });

  it('is back though the list can’t be read again, without what a test said before', async () => {
    const { at, signIn } = led();
    const { end } = show([PLAN, GEMINI], 'chatgpt', {
      signIn,
      reads: 2,
      test: () => Promise.reject(new ProviderError('auth', 'The session has ended.')),
    });
    end('chatgpt');
    await userEvent.click(button('Test it'));
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    await at.finish({ ...PLAN, model: 'gpt-luna' });
    await expect.element(rows().first()).toMatchTextContent(/The model gpt-luna/);
    // Another was in use meanwhile, and still is.
    await expect.element(rows().nth(1)).toMatchTextContent(/In use/);
    expect(buttons()).toEqual(['Change', 'Test it', 'Sign out', 'Use this one']);
    await expect
      .element(rows().first())
      .toMatchTextContent(
        /^Your ChatGPT planThe model gpt-luna ChangeTest itSign outUse this one$/,
      );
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

  it('leads with ChatGPT’s, or else the first, where none can be used, and with neither where another is in use', async () => {
    const free = connection(FREE_CONNECTION_ID, 'openrouter', 'lark/eight:free');
    const again = 'Sign in again';
    show([GEMINI, PLAN], undefined, { signedOut: ['chatgpt', 'gemini'] });
    await expect.element(button(CHATGPT, rows().nth(1))).toBeVisible();
    const besideIt = paint('Paste its key');
    unmount();

    show([free, GEMINI], undefined, { signedOut: [FREE_CONNECTION_ID, 'gemini'] });
    await expect.element(button('Paste its key', rows().nth(1))).toBeVisible();
    await expect
      .element(page.getByText(/^fillfree uses one AI/))
      .toMatchTextContent(/Yours are signed out, so it asks you instead\.$/);
    const [leads, follows] = [paint(again), paint('Paste its key', rows().nth(1))];
    expect(leads).not.toBe(follows);
    expect(besideIt).toBe(follows);
    unmount();

    show([free, OLLAMA], FREE_CONNECTION_ID, { signedOut: [FREE_CONNECTION_ID] });
    await expect.element(rows().nth(1)).toMatchTextContent(/In use/);
    await expect
      .element(page.getByText(/^fillfree uses one AI/))
      .toMatchTextContent(/Check that it works, or choose another\.$/);
    expect(paint(again)).toBe(follows);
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
    await expect.element(button(CHATGPT)).toBeVisible();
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
    await expect.element(button(CHATGPT)).toBeVisible();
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
