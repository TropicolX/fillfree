import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ProviderError } from '../../ai/errors';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import type { Connection } from '../../ai/connection';
import type { Ending, WayIn } from '../ai-sign-in/way-in';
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

const STEPS = ['Sign in on OpenAI’s page', 'Check your plan', 'Write with it'];

/**
 * A sign-in the test takes from step to step, on a company's page that isn't there. `onUndo` is
 * told when what it left behind is taken back.
 */
function led(onUndo: () => void = () => undefined) {
  const at: {
    tab: (show: () => void) => void;
    check: () => void;
    write: () => void;
    finish: (connection: Connection, waits?: Ending) => Promise<void>;
    fail: (ending: Ending, why?: Error) => void;
  } = {
    tab: () => undefined,
    check: () => undefined,
    write: () => undefined,
    finish: () => Promise.resolve(),
    fail: () => undefined,
  };
  let ending: Ending | undefined;
  const signIn: WayIn = {
    steps: STEPS.map((words) => ({ words, title: words })),
    connect: ({ connections, signal, onAt, onTab }) =>
      new Promise((resolve, reject) => {
        ending = undefined;
        onAt(0, { small: 'It’s in the next tab.' });
        signal.addEventListener('abort', () => {
          reject(new ProviderError('cancelled', 'Stopped.'));
        });
        at.tab = onTab;
        at.check = () => {
          onAt(1, { small: 'Signed in as ada@example.com' });
        };
        at.write = () => {
          onAt(2, { small: 'Signed in as ada@example.com' });
        };
        at.finish = async (connection, waits) => {
          await connections.save(connection);
          ending = waits;
          resolve({
            connection,
            ...(waits && { waits: new ProviderError('quota', 'None is left.') }),
          });
        };
        at.fail = (how, why = new ProviderError('unavailable', 'It didn’t answer.')) => {
          ending = how;
          reject(why);
        };
      }),
    endingOf: () => ending,
    undo: () => {
      onUndo();
      return Promise.resolve();
    },
  };
  return { at, signIn };
}

const USED_UP: Ending = {
  title: 'You’ve reached your ChatGPT usage limit.',
  body: 'You’re signed in, so there’s nothing to do again.',
  code: 'E999',
  ways: [
    { href: 'https://example.com/usage', words: 'Manage usage' },
    { does: 'go-on', words: 'Continue' },
  ],
};
const UNREACHED: Ending = {
  title: 'fillfree couldn’t reach OpenAI.',
  body: 'Check your internet connection.',
  code: 'E998',
  ways: [
    { does: 'again', words: 'Try again' },
    { does: 'elsewhere', words: 'Pick another way' },
  ],
};
const CLOSED: Ending = {
  title: 'Nothing was connected.',
  body: 'OpenAI’s page was closed before you signed in.',
  isCalm: true,
  ways: UNREACHED.ways,
};
/** The step a followed sign-in is on. */
const step = () => document.querySelector('[aria-current="step"]')?.textContent;
/** A row by what's in it, as a followed sign-in's steps are items of a list too. */
const rowOf = (words: string) => page.getByRole('listitem').filter({ hasText: words }).first();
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

  it('is signed in to again from its row, step by step, and is back in use', async () => {
    const { at, signIn } = led();
    const { asked } = show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    expect(buttons()).toEqual(['Stop']);
    expect(step()).toBe('Sign in on OpenAI’s pageIt’s in the next tab.');
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Sign in on OpenAI’s page. It’s in the next tab.');
    let wasShown = 0;
    at.tab(() => {
      wasShown += 1;
    });
    await userEvent.click(button('Show me the tab'));
    expect(wasShown).toBe(1);

    // Signed in, so it isn't signed out by its name.
    button('Stop').element().focus();
    at.check();
    await expect
      .element(rows().first())
      .toMatchTextContent(/^Your ChatGPT plan You’re signed in\./);
    expect(step()).toBe('Check your planSigned in as ada@example.com');
    await expect.element(button('Stop')).toHaveFocus();
    await expect.element(button('Show me the tab')).not.toBeInTheDocument();
    at.write();
    await expect.poll(step).toMatch(/^Write with it/);

    await at.finish({ ...PLAN, model: 'gpt-luna' });
    await expect.element(page.getByText('In use')).toBeVisible();
    await expect.element(rows().first()).toMatchTextContent(/The model gpt-luna/);
    expect(buttons()).toEqual(['Change', 'Test it', 'Sign out']);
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

  it('leaves the keyboard where they’ve gone, as it moves on and as it’s back', async () => {
    const { at, signIn } = led();
    show([PLAN, OLLAMA], 'ollama', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    const elsewhere = button('Test it', rowOf('Ollama'));
    elsewhere.element().focus();
    at.check();
    await expect.poll(step).toMatch(/^Check your plan/);
    await settled();
    await expect.element(elsewhere).toHaveFocus();
    await at.finish(PLAN);
    await expect.element(button('Use this one')).toBeVisible();
    await settled();
    await expect.element(elsewhere).toHaveFocus();
  });

  it('says under its row why a try didn’t connect, with the way on from there', async () => {
    const { at, signIn } = led();
    const { asked } = show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    at.fail(UNREACHED);
    await expect.element(button('Try again')).toHaveFocus();
    await expect.element(rows().first()).toMatchTextContent(/^Your ChatGPT plan Signed outSign in/);
    expect(buttons()).toEqual(['Remove', 'Try again', 'Pick another way']);
    await expect.element(page.getByText(/^E998/)).toBeVisible();
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('fillfree couldn’t reach OpenAI. Check your internet connection.');

    await userEvent.click(button('Try again'));
    await expect.element(button('Stop')).toHaveFocus();
    await expect.element(page.getByText('fillfree couldn’t reach OpenAI.')).not.toBeInTheDocument();

    // Their own no isn't an error, and has no code.
    at.fail(CLOSED);
    await expect.element(button('Try again')).toHaveFocus();
    await expect.element(name('Nothing was connected.')).toBeVisible();
    await expect.element(page.getByText(/^E9/)).not.toBeInTheDocument();
    await userEvent.click(button('Pick another way'));
    expect(asked.toConnect).toBe(1);
  });

  it('is one that works, saying why, where they’re signed in and no model could answer', async () => {
    const { at, signIn } = led();
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    at.check();
    await at.finish(PLAN, USED_UP);
    await expect.element(page.getByText('In use')).toBeVisible();
    await expect.element(rows().first()).not.toMatchTextContent(/Signed out/);
    // Said as a test that failed is: there's nothing here to go on to.
    expect(buttons()).toEqual(['Change', 'Test it', 'Sign out']);
    await expect
      .element(page.getByRole('paragraph').filter({ hasText: 'usage limit' }))
      .toMatchTextContent(/nothing to do again\. Manage usage$/);
    await expect
      .element(page.getByRole('link', { name: 'Manage usage' }))
      .toHaveAttribute('href', 'https://example.com/usage');
    await expect.element(page.getByText(/^E999/)).toBeVisible();
    await expect.element(name('Your ChatGPT plan')).toHaveFocus();
    await expect
      .element(page.getByRole('status'))
      .toMatchTextContent(
        /^Your ChatGPT plan is connected again\. You’ve reached your ChatGPT usage limit\./,
      );
  });

  it('is one that works, saying why, where it ended without an answer but they’re signed in', async () => {
    const { at, signIn } = led();
    const { begin } = show([PLAN, GEMINI, OLLAMA], 'gemini', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    begin('chatgpt');
    at.check();
    // The list is read for another reason meanwhile, and the keyboard is on the one they chose.
    await userEvent.click(button('Use this one', rowOf('Ollama')));
    await expect.element(button('Test it')).toBeVisible();
    at.fail(UNREACHED);
    await expect.element(rows().first()).toMatchTextContent(/Check your internet connection\./);
    await settled();
    await expect.element(name('Ollama')).toHaveFocus();
  });

  it('leaves the keyboard where they’ve gone as a try fails', async () => {
    const { at, signIn } = led();
    show([PLAN, OLLAMA], 'ollama', { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    await expect.element(button('Stop')).toHaveFocus();
    const elsewhere = button('Test it', rowOf('Ollama'));
    elsewhere.element().focus();
    at.fail(UNREACHED);
    await expect.element(button('Try again')).toBeVisible();
    await settled();
    await expect.element(elsewhere).toHaveFocus();
  });

  it('is as it was once they press “Stop”, with what the sign-in left taken back', async () => {
    let undone = 0;
    const { at, signIn } = led(() => {
      undone += 1;
    });
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    at.check();
    await expect.poll(step).toMatch(/^Check your plan/);
    await userEvent.click(button('Stop'));
    await expect.element(button(CHATGPT)).toHaveFocus();
    expect(buttons()).toEqual(['Remove', CHATGPT]);
    await expect
      .element(rows().first())
      .toMatchTextContent(/Signed outSign in again and fillfree can use it\./);
    await expect
      .element(page.getByRole('status'))
      .toHaveTextContent('Stopped. Nothing was connected.');
    expect(undone).toBe(1);
  });

  it('takes the sign-in back where they have no plan to use, as it’s no use to them', async () => {
    let undone = 0;
    const { at, signIn } = led(() => {
      undone += 1;
    });
    show([PLAN], undefined, { signedOut: ['chatgpt'], signIn });
    await userEvent.click(button(CHATGPT));
    at.check();
    at.fail(
      {
        title: 'This account has no Plus or Pro plan.',
        body: 'fillfree can only use a ChatGPT account that has one.',
        ways: [
          { does: 'free', words: 'Use free models' },
          { does: 'account', words: 'Sign in with another account' },
        ],
      },
      new ProviderError('auth', 'There’s no plan.'),
    );
    // Only what this page can do is offered.
    await expect.element(button('Sign in with another account')).toHaveFocus();
    expect(buttons()).toEqual(['Remove', 'Sign in with another account']);
    expect(undone).toBe(1);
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
        /^Your ChatGPT planThe model gpt-luna ChangeTest itSign outUse this oneConnected again\.$/,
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
