import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '../../ai/connection';
import { providerFor, type Trial } from '../../ai/connections';
import { ProviderError, type ProviderErrorKind } from '../../ai/errors';
import { listModels, type ModelChoice } from '../../ai/models';
import { NotKeptError } from '../../ai/not-kept';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { SiteAccessDenied } from '../../ai/sites';
import type { ListedWayIn } from './listed';
import { keyWayIn } from './own-key';
import { serverWayIn, type ServerKind } from './own-server';
import type { Ending } from './way-in';

/*
 * The ways in by what's typed: a key of theirs, or a server's address. The browser's permission,
 * the provider's list and its answers are stand-ins.
 */

const request = vi.hoisted(() => vi.fn<(asked: { origins: string[] }) => Promise<boolean>>());
vi.mock('wxt/browser', () => ({ browser: { permissions: { request } } }));
vi.mock('../../ai/chatgpt/browser-account', () => ({ chatGptAccount: () => ({}) }));
vi.mock('../../ai/models', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listModels: vi.fn(),
}));
vi.mock('../../ai/connections', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  providerFor: vi.fn(),
}));

const LARK: ModelChoice = { id: 'lark-1', name: 'Lark 1', contextTokens: 64_000 };
const WREN: ModelChoice = { id: 'wren-2', name: 'Wren 2' };
const KEY = 'key-for-a-test-not-real';
const ADDRESS = new URL('http://localhost:8080/v1');

beforeEach(() => {
  request.mockResolvedValue(true);
  vi.mocked(listModels).mockResolvedValue([LARK, WREN]);
  answers({ text: 'ready' });
});
afterEach(() => {
  vi.resetAllMocks();
});

/** What the AI answers, one request after another. */
function answers(...steps: ScriptStep[]) {
  const ai = scriptedProvider(steps);
  vi.mocked(providerFor).mockResolvedValue(ai);
  return ai;
}

/** Goes in by `way`, picking `picks` of what's offered, and says how it went. */
async function go(
  way: ListedWayIn,
  { picks = WREN, trial }: { picks?: ModelChoice; trial?: Trial } = {},
) {
  const at: [number, string | undefined][] = [];
  const offered: [string[], string | undefined][] = [];
  const kept: [Connection, string | undefined][] = [];
  const made = await way
    .connect({
      ...{ trial, signal: new AbortController().signal, onTab: () => undefined },
      connections: {
        list: () => Promise.resolve([]),
        save: (connection, key) => {
          kept.push([connection, key]);
          return Promise.resolve();
        },
      },
      onAt: (step, going) => {
        at.push([step, going?.small]);
      },
      choose: (models, before) => {
        offered.push([models.map(({ name }) => name), before?.name]);
        return Promise.resolve(picks);
      },
    })
    .catch((error: unknown) => ({ failed: error }));
  return { at, offered, kept, made, error: 'failed' in made ? made.failed : undefined };
}

const failing = (kind: ProviderErrorKind): ScriptStep => ({
  error: new ProviderError(kind, 'Not for them to read.'),
});
const said = (ending: Ending | undefined) =>
  ending && {
    says: `${ending.title} ${ending.body}`,
    code: ending.code,
    onField: ending.onField === true,
    ways: ending.ways.map(({ words }) => words),
  };

describe('an AI by its key', () => {
  it('finds the models, has one picked, and keeps that one and the key once it’s answered', async () => {
    const ai = answers({ text: 'I moved the harbour’s timetable online.' });
    const trial: Trial = {
      messages: [{ role: 'user', content: 'Tell us about yourself.' }],
      keep: (answer) => answer,
    };
    const went = await go(keyWayIn('openai', KEY), { trial });
    expect(request).toHaveBeenCalledWith({ origins: ['https://api.openai.com/*'] });
    expect(vi.mocked(listModels).mock.calls).toEqual([
      ['openai', { baseUrl: undefined, apiKey: KEY }],
    ]);
    expect(went.at).toEqual([
      [0, undefined],
      [1, undefined],
      [2, 'Wren 2 writes one short answer, from your resume.'],
    ]);
    expect(went.offered).toEqual([[['Lark 1', 'Wren 2'], undefined]]);
    expect(ai.requests[0]?.messages).toEqual(trial.messages);
    expect(went.made).toMatchObject({
      connection: { id: 'openai', kind: 'openai', model: 'wren-2' },
      wrote: 'I moved the harbour’s timetable online.',
    });
    expect(went.kept).toEqual([[expect.objectContaining({ model: 'wren-2' }), KEY]]);
    // It was tried with the key in hand, before that was anywhere else.
    const { secrets } = vi.mocked(providerFor).mock.calls[0]?.[1] ?? {};
    expect(await secrets?.get('provider:openai:api-key')).toBe(KEY);
    expect(await secrets?.get('provider:gemini:api-key')).toBeUndefined();
  });

  it('asks nothing where there’s one model to pick, and says which is being tried', async () => {
    vi.mocked(listModels).mockResolvedValue([LARK]);
    const went = await go(keyWayIn('openai', KEY));
    expect(went.offered).toEqual([]);
    expect(went.at).toEqual([
      [0, undefined],
      [2, 'Lark 1'],
    ]);
    // How much it can read is its list's to say, over what its kind usually can.
    expect(went.kept[0]?.[0]).toMatchObject({
      model: 'lark-1',
      capabilities: { contextTokens: 64_000 },
    });
  });

  it('asks the browser before anything else, and nothing of the company on a no', async () => {
    request.mockResolvedValue(false);
    const way = keyWayIn('gemini', KEY);
    const { error, kept } = await go(way);
    expect(error).toBeInstanceOf(SiteAccessDenied);
    expect(listModels).not.toHaveBeenCalled();
    expect(kept).toEqual([]);
    expect(way.endingOf(error, false)).toMatchObject({
      title: 'Nothing was connected.',
      isCalm: true,
      body: expect.stringContaining('choose Allow') as string,
    });
  });

  it('says a key it doesn’t take on the field, where it’s put right', async () => {
    vi.mocked(listModels).mockRejectedValue(new ProviderError('auth', 'No.'));
    const way = keyWayIn('openai', KEY);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))).toEqual({
      says: 'OpenAI didn’t accept this key. Check that the whole key was copied.',
      ...{ code: undefined, onField: true, ways: [] },
    });
  });

  it('keeps nothing where the model doesn’t answer, and tries the same one again without asking', async () => {
    answers(failing('overloaded'), { text: 'ready' });
    const way = keyWayIn('openai', KEY);
    const first = await go(way);
    expect(first.kept).toEqual([]);
    expect(said(way.endingOf(first.error, false))).toMatchObject({
      code: 'E208',
      ways: ['Try again', 'Pick another model', 'Pick another way'],
    });
    const second = await go(way);
    expect(second.at).toEqual([[2, 'Wren 2']]);
    expect(second.kept).toHaveLength(1);
    expect(listModels).toHaveBeenCalledTimes(1);
  });

  it('offers the list again for another model, with the one that didn’t answer to begin with', async () => {
    answers(failing('overloaded'), { text: 'ready' });
    const way = keyWayIn('openai', KEY);
    await go(way);
    way.unpick();
    const second = await go(way, { picks: LARK });
    expect(second.offered).toEqual([[['Lark 1', 'Wren 2'], 'Wren 2']]);
    expect(second.kept[0]?.[0]).toMatchObject({ model: 'lark-1' });
  });

  it('offers no other model where there’s only the one', async () => {
    vi.mocked(listModels).mockResolvedValue([LARK]);
    answers(failing('overloaded'));
    const way = keyWayIn('openai', KEY);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))?.ways).toEqual(['Try again', 'Pick another way']);
  });

  it('says where to add credit when there’s none', async () => {
    answers(failing('quota'));
    const way = keyWayIn('openai', KEY);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))).toMatchObject({
      says: 'OpenAI has no credit left. Add credit with OpenAI, then try again.',
      code: 'E207',
    });
  });

  it('says when a day’s limit ends, as there’s no credit to add', async () => {
    answers(failing('quota'));
    const way = keyWayIn('gemini', KEY);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))).toMatchObject({
      says: 'Gemini’s daily limit is used up. It resets at midnight Pacific time. Try again then, or pick another model.',
      code: 'E206',
      ways: ['Try again', 'Pick another model', 'Pick another way'],
    });
    vi.mocked(listModels).mockResolvedValue([LARK]);
    answers(failing('quota'));
    const only = keyWayIn('gemini', KEY);
    const went = await go(only);
    expect(said(only.endingOf(went.error, false))).toMatchObject({
      says: 'Gemini’s daily limit is used up. It resets at midnight Pacific time. Try again then, or pick another way.',
      ways: ['Try again', 'Pick another way'],
    });
  });

  it('says so where the key has no models to use, and takes another', async () => {
    vi.mocked(listModels).mockResolvedValue([]);
    const way = keyWayIn('openai', KEY);
    const { error, at } = await go(way);
    expect(at).toEqual([[0, undefined]]);
    expect(said(way.endingOf(error, false))).toMatchObject({
      says: 'Your OpenAI account has no models fillfree can use. Check the key belongs to the account you meant.',
      ways: ['Paste another key', 'Pick another way'],
    });
  });

  it('says this computer couldn’t keep it where that’s what went wrong', () => {
    expect(keyWayIn('openai', KEY).endingOf(new NotKeptError('No room.'), false)).toMatchObject({
      code: 'E721',
    });
  });

  it('says nothing of a stop', () => {
    const stop = new ProviderError('cancelled', 'Stopped.');
    expect(keyWayIn('openai', KEY).endingOf(stop, false)).toBeUndefined();
  });
});

describe('a server at an address', () => {
  it('asks the browser for its own site, and keeps its address with it', async () => {
    const { kept } = await go(serverWayIn('local', ADDRESS, undefined));
    expect(request).toHaveBeenCalledWith({ origins: ['http://localhost/*'] });
    expect(vi.mocked(listModels).mock.calls[0]?.[1]).toEqual({
      ...{ baseUrl: 'http://localhost:8080/v1', apiKey: undefined },
    });
    expect(kept).toEqual([
      [expect.objectContaining({ baseUrl: 'http://localhost:8080/v1', kind: 'local' }), undefined],
    ]);
  });

  it.each<[ServerKind, string | undefined, string, boolean]>([
    ['ollama', undefined, 'Ollama turned fillfree away.', false],
    ['lm-studio', undefined, 'LM Studio asks for a key.', true],
    ['lm-studio', KEY, 'LM Studio didn’t accept this key.', true],
    ['compatible', undefined, 'Your endpoint asks for a key.', true],
  ])('says what being turned away means there (%s, %s)', async (kind, key, title, onField) => {
    vi.mocked(listModels).mockRejectedValue(new ProviderError('auth', 'No.'));
    const way = serverWayIn(kind, ADDRESS, key);
    const { error } = await go(way);
    const ending = way.endingOf(error, false);
    expect([ending?.title, ending?.onField === true]).toEqual([title, onField]);
  });

  it('names the address it couldn’t reach, and leads to a look again or another address', async () => {
    vi.mocked(listModels).mockRejectedValue(new TypeError('Failed to fetch'));
    const way = serverWayIn('ollama', new URL('http://localhost:11434/v1'), undefined);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))).toMatchObject({
      // Nothing about the internet: it's on this computer.
      says: 'fillfree couldn’t reach Ollama at localhost:11434. Check that Ollama is running, then try again.',
      ways: ['Look again', 'Change the address', 'Pick another way'],
    });
  });

  it('says how to get a model where it has none, and looks again', async () => {
    vi.mocked(listModels).mockResolvedValueOnce([]);
    const way = serverWayIn('ollama', ADDRESS, undefined);
    const { error } = await go(way);
    expect(said(way.endingOf(error, false))).toMatchObject({
      says: 'Ollama has no models yet. Pull one with ollama pull, then look again.',
      ways: ['Look again', 'Pick another way'],
    });
    expect((await go(way)).kept).toHaveLength(1);
  });
});
