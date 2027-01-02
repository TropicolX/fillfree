import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignInError, type SignInFailure } from '../../ai/chatgpt/authorize';
import { chatGptConnection, connectChatGpt } from '../../ai/chatgpt/connect';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError, type ProviderErrorKind } from '../../ai/errors';
import { NotKeptError } from '../../ai/not-kept';
import { connectFreeOpenRouter, freeConnection } from '../../ai/openrouter/free-connection';
import { OpenRouterSignInError, type ConnectFailure } from '../../ai/openrouter/sign-in';
import { chatGptWayIn } from './chatgpt';
import { chromeAiWayIn } from './chrome-ai';
import { openRouterWayIn } from './openrouter';
import type { Ending, Going, WayIn } from './way-in';

/*
 * The two ways in that sign in on a company's page, and Chrome's own AI: which of their steps
 * they're on, where the next try starts, and how each ending is said, over a stand-in for the AI
 * layer.
 */

const signOut = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock('../../ai/chatgpt/browser-account', () => ({ chatGptAccount: () => ({ signOut }) }));
vi.mock('../../ai/chatgpt/connect', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectChatGpt: vi.fn(),
  chatGptConnection: vi.fn(),
}));
vi.mock('../../ai/openrouter/free-connection', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectFreeOpenRouter: vi.fn(),
  freeConnection: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
});

const MADE = {
  connection: {
    ...{ id: 'chatgpt', kind: 'chatgpt', model: 'gpt-sol' },
    capabilities: DEFAULT_CAPABILITIES.chatgpt,
  } satisfies Connection,
};
const connections = { list: () => Promise.resolve([]), save: () => Promise.resolve() };

/** Goes in by `way`, and says what each step was told. */
async function go(way: WayIn) {
  const at: [number, Going | undefined][] = [];
  const went = way.connect({
    ...{ connections, trial: undefined, signal: new AbortController().signal },
    onAt: (step, going) => {
      at.push([step, going]);
    },
    onTab: () => undefined,
    choose: () => Promise.reject(new Error('There’s nothing to pick.')),
  });
  await went.catch(() => undefined);
  return at;
}

const said = (ending: Ending | undefined) =>
  ending && {
    says: `${ending.title} ${ending.body}`,
    isCalm: ending.isCalm === true,
    code: ending.code,
    ways: ending.ways.map(({ words }) => words),
  };
const failing = (kind: ProviderErrorKind) => new ProviderError(kind, 'Not for them to read.');
const RETRY = ['Try again', 'Pick another way'];

describe('signing in with ChatGPT', () => {
  it('is on OpenAI’s page, then checks the plan, then writes', async () => {
    vi.mocked(connectChatGpt).mockImplementation((_, { onSignedIn, onTrying }) => {
      onSignedIn?.({ subject: 'them', email: 'ada@example.com' });
      onTrying?.();
      return Promise.resolve(MADE);
    });
    expect(await go(chatGptWayIn())).toEqual([
      [0, { small: 'It’s in the next tab. This page carries on when you’re done.' }],
      [1, { small: 'Signed in as ada@example.com.' }],
      [2, { small: undefined }],
    ]);
  });

  it('starts the next try at the plan once they’re signed in, and on its page once that’s undone', async () => {
    const way = chatGptWayIn();
    vi.mocked(connectChatGpt).mockImplementation((_, { onSignedIn }) => {
      onSignedIn?.({ subject: 'them', email: 'ada@example.com' });
      return Promise.reject(failing('network'));
    });
    vi.mocked(chatGptConnection).mockResolvedValue(MADE);
    await go(way);
    expect(await go(way)).toEqual([[1, { small: 'Signed in as ada@example.com.' }]]);
    expect(connectChatGpt).toHaveBeenCalledTimes(1);

    await way.undo();
    expect(signOut).toHaveBeenCalledTimes(1);
    await go(way);
    expect(connectChatGpt).toHaveBeenCalledTimes(2);
  });

  it('signs nobody out who didn’t sign in from here', async () => {
    await chatGptWayIn().undo();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('asks for the account with the plan, after one that had none', async () => {
    const way = chatGptWayIn();
    vi.mocked(connectChatGpt).mockRejectedValue(failing('auth'));
    expect(said(way.endingOf(new SignInError('no-plan', 'None.'), false))).toEqual({
      says: 'This account has no Plus or Pro plan. fillfree can only use a ChatGPT account that has one.',
      isCalm: false,
      code: 'E201',
      ways: ['Use free models', 'Sign in with another account'],
    });
    expect(await go(way)).toEqual([
      [0, { small: 'It’s in the next tab. Use the account with the plan.' }],
    ]);
    // OpenAI says the same of a plan that can't be shared, and only as a model is tried.
    const shared = new ProviderError('bad-request', 'No.', {
      code: 'subscription_sharing_user_not_eligible',
    });
    expect(way.endingOf(shared, false)?.code).toBe('E201');
  });

  it.each<[SignInFailure, string]>([
    [
      'no-access',
      'Nothing was connected. Your browser asks before fillfree talks to OpenAI. Try again, and choose Allow.',
    ],
    ['closed', 'Nothing was connected. The sign-in page was closed before it finished.'],
    ['denied', 'Nothing was connected. fillfree wasn’t given the go-ahead on OpenAI’s page.'],
  ])('is calm where somebody said no (%s)', (reason, says) => {
    expect(said(chatGptWayIn().endingOf(new SignInError(reason, 'No.'), false))).toEqual({
      ...{ says, isCalm: true, code: undefined, ways: RETRY },
    });
  });

  it.each<SignInFailure>(['failed', 'signed-out', 'unregistered'])(
    'says the sign-in didn’t finish, with its code (%s)',
    (reason) => {
      const ending = said(chatGptWayIn().endingOf(new SignInError(reason, 'No.'), false));
      expect(ending).toMatchObject({ isCalm: false, code: 'E222', ways: RETRY });
    },
  );

  it('leads to “Manage usage” at a limit, and keeps it connected', () => {
    expect(said(chatGptWayIn().endingOf(failing('quota'), true))).toMatchObject({
      says: 'You’ve reached your ChatGPT usage limit. You’re signed in, so there’s nothing to do again. Your ChatGPT settings say when it resets.',
      ways: ['Manage usage', 'Continue'],
    });
  });
});

describe('signing in with OpenRouter', () => {
  it('is on OpenRouter’s page, then finds a free model, then writes', async () => {
    vi.mocked(connectFreeOpenRouter).mockImplementation((_, { onSignedIn, onTrying }) => {
      onSignedIn?.('key-for-a-test-not-real');
      onTrying?.();
      return Promise.resolve(MADE);
    });
    expect((await go(openRouterWayIn())).map(([step]) => step)).toEqual([0, 1, 2]);
  });

  it('starts the next try at the models once they’re signed in, and on its page once that’s undone', async () => {
    const way = openRouterWayIn();
    vi.mocked(connectFreeOpenRouter).mockImplementation((_, { onSignedIn }) => {
      onSignedIn?.('key-for-a-test-not-real');
      return Promise.reject(failing('network'));
    });
    vi.mocked(freeConnection).mockResolvedValue(MADE);
    await go(way);
    expect(await go(way)).toEqual([[1, { small: 'Signed in.' }]]);
    expect(vi.mocked(freeConnection).mock.calls[0]?.[0]).toBe('key-for-a-test-not-real');

    await way.undo();
    await go(way);
    expect(connectFreeOpenRouter).toHaveBeenCalledTimes(2);
  });

  it.each<[ConnectFailure, string | undefined, string[]]>([
    ['no-access', undefined, RETRY],
    ['closed', undefined, RETRY],
    ['denied', undefined, RETRY],
    ['failed', 'E222', RETRY],
    ['expired', 'E224', RETRY],
    ['no-free-models', 'E225', ['Open its privacy settings', ...RETRY]],
  ])('ends with its own way on (%s)', (reason, code, ways) => {
    const ending = openRouterWayIn().endingOf(new OpenRouterSignInError(reason, 'No.'), false);
    expect(said(ending)).toMatchObject({ isCalm: code === undefined, code, ways });
  });

  it('never blames a pasted key for the one its own sign-in made', () => {
    expect(openRouterWayIn().endingOf(failing('auth'), false)?.code).toBe('E223');
  });

  it('keeps it connected where no free model could answer, and says till when', () => {
    const way = openRouterWayIn();
    expect(said(way.endingOf(failing('overloaded'), true))).toMatchObject({
      code: 'E227',
      ways: ['Continue', 'Try now'],
    });
    expect(said(way.endingOf(failing('quota'), true))).toMatchObject({
      says: expect.stringMatching(/They come back at \d/) as string,
      code: 'E226',
      ways: ['Continue', 'Pick another way'],
    });
    expect(said(way.endingOf(failing('network'), true))).toMatchObject({
      says: expect.stringMatching(/Check your internet connection\.$/) as string,
      ways: ['Try again', 'Continue'],
    });
  });
});

describe('Chrome’s built-in AI', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** A stand-in for Chrome's own, each session of it made as `sessions` says, in turn. */
  const chrome = (...sessions: ((monitor: EventTarget) => Promise<unknown>)[]) => {
    const create = vi.fn((options: { monitor?: (monitor: EventTarget) => void }) => {
      const monitor = new EventTarget();
      options.monitor?.(monitor);
      return sessions.shift()?.(monitor) ?? Promise.reject(new Error('Not in this test.'));
    });
    vi.stubGlobal('LanguageModel', { availability: () => Promise.resolve('available'), create });
  };
  const ready = () =>
    Promise.resolve({ prompt: () => Promise.resolve('ready'), destroy: () => undefined });
  const gone = () => Promise.reject(new DOMException('It’s gone.', 'InvalidStateError'));
  const downloads = (monitor: EventTarget) => {
    for (const loaded of [0.4, 1]) {
      monitor.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded }));
    }
    return ready();
  };

  it('is downloaded first, its mark filling by what’s here, then tried', async () => {
    chrome(downloads, ready);
    expect(await go(chromeAiWayIn(false))).toEqual([
      [0, { small: '0% downloaded.', done: 0 }],
      [0, { small: '40% downloaded.', done: 0.4 }],
      [0, { small: 'Chrome is unpacking it. This can take a minute.' }],
      [1, { small: undefined }],
    ]);
  });

  it('is tried at once where it’s here', async () => {
    chrome(ready);
    expect(await go(chromeAiWayIn(true))).toEqual([[1, { small: undefined }]]);
  });

  it('is fetched again on the next try, where Chrome dropped it since', async () => {
    chrome(gone, downloads, ready);
    const way = chromeAiWayIn(true);
    await go(way);
    expect(way.steps[0]?.words).toBe('It’s on this computer');
    expect((await go(way)).map(([step, going]) => [step, going?.small])).toEqual([
      [0, 'Checking it’s still here.'],
      [0, '40% downloaded.'],
      [0, 'Chrome is unpacking it. This can take a minute.'],
      [1, undefined],
    ]);
    expect(way.steps[0]?.words).toBe('Download it to this computer');
  });
});

describe.each([
  ['ChatGPT', chatGptWayIn],
  ['OpenRouter', openRouterWayIn],
])('either way in (%s)', (_, wayIn) => {
  it('says nothing of a stop', () => {
    expect(wayIn().endingOf(failing('cancelled'), false)).toBeUndefined();
  });

  it('says what’s safe where the network went', () => {
    expect(said(wayIn().endingOf(new TypeError('Failed to fetch'), false))).toMatchObject({
      says: expect.stringMatching(
        /Check your internet connection\. Your resume and answers are safe on this device\.$/,
      ) as string,
      ways: RETRY,
    });
  });

  it('says this computer couldn’t keep it, not that the AI did anything', () => {
    expect(said(wayIn().endingOf(new NotKeptError('No room.'), false))).toEqual({
      says: 'Nothing was connected. fillfree couldn’t save your AI. Try again.',
      isCalm: false,
      code: 'E721',
      ways: RETRY,
    });
  });
});
