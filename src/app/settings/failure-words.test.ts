import { describe, expect, it } from 'vitest';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { ProviderError } from '../../ai/errors';
import { NotKeptError } from '../../ai/not-kept';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { SiteAccessDenied } from '../../ai/sites';
import { failureWords, refOf } from './failure-words';

/** What a failure says in settings, without its code. */
const said = (...args: Parameters<typeof failureWords>) => failureWords(...args).words;

const connection = (kind: Connection['kind'], extra: Partial<Connection> = {}): Connection => ({
  id: kind,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...extra,
});

describe('what a failed request says in settings', () => {
  it('says what happened, then what to do, in the AI layer’s words', () => {
    expect(
      said(new ProviderError('overloaded', 'Service busy'), connection('gemini'), false, 'row'),
    ).toBe('Gemini is busy right now. This is on Gemini’s side. Try again in a few minutes.');
  });

  it('says a request that ran out of its minute didn’t answer, not that it took too long', () => {
    expect(said(new Error('aborted'), connection('ollama'), true, 'row')).toBe(
      'Ollama didn’t answer within a minute. Try again in a moment.',
    );
  });

  it('says what was changed couldn’t be kept as what it is, with nothing of the AI’s', () => {
    const unkept = new NotKeptError('No room.');
    const { words, code } = failureWords(unkept, connection('openai'), false, 'pasting');
    expect([words, code]).toEqual(['fillfree couldn’t save your AI. Try again.', 'E721']);
  });

  it('says to add fillfree to Claude again where its helper refuses the key, with none to paste', () => {
    const refused = new ProviderError('auth', 'The helper doesn’t know this key.', {
      code: 'refused',
    });
    expect(said(refused, connection('desktop'), false, 'row')).toBe(
      'Claude doesn’t know this fillfree any more. Add fillfree to Claude again in settings.',
    );
  });

  it('says what to do about a model that’s gone for where the person is, not “in settings”', () => {
    const gone = new ProviderError('model-not-found', 'No such model.');
    const openai = connection('openai');

    // On a connection's row, "Change" is beside its model; in "Change model", they're choosing.
    expect(said(gone, openai, false, 'row')).toBe(
      'OpenAI doesn’t have that model. Choose another with “Change”, beside the model.',
    );
    expect(said(gone, openai, false, 'choosing')).toBe(
      'OpenAI doesn’t have that model. Choose another one.',
    );
    const refused = new ProviderError('bad-request', 'Bad request');
    expect(said(refused, openai, false, 'row')).toBe(
      'OpenAI couldn’t handle that request. Try again, or choose another model with “Change”.',
    );
    expect(said(refused, openai, false, 'choosing')).toBe(
      'OpenAI couldn’t handle that request. Try again, or choose another one.',
    );
    // With no list got, there's nothing to choose from and no "Change" in sight.
    expect(said(refused, openai, false, 'listing')).toBe(
      'OpenAI couldn’t handle that request. Try again in a moment.',
    );
    expect(said(gone, openai, false, 'listing')).toBe(
      'OpenAI doesn’t have that model. Try again in a moment.',
    );
  });

  it('never points at “Change” on a row that has none: Chrome’s built-in AI has one model', () => {
    const chrome = connection('chrome-ai');

    expect(said(new ProviderError('bad-request', 'Bad request'), chrome, false, 'row')).toBe(
      'Chrome’s built-in AI couldn’t handle that request. Try again in a moment.',
    );
    expect(said(new ProviderError('model-not-found', 'No such model.'), chrome, false, 'row')).toBe(
      'Chrome’s built-in AI doesn’t have that model. Try again in a moment.',
    );
  });

  it('in “Change key”, says to paste the key again there, and what a model failure means for it', () => {
    const openai = connection('openai');

    expect(said(new ProviderError('auth', 'Incorrect API key.'), openai, false, 'pasting')).toBe(
      'OpenAI didn’t accept the key. Check that the whole key was copied, then paste it again.',
    );
    // The key is tried on the connection's model: with that gone, the key hasn't been judged.
    expect(
      said(new ProviderError('model-not-found', 'No such model.'), openai, false, 'pasting'),
    ).toBe(
      'OpenAI doesn’t have that model. Choose another model with “Change” first, then try the key again.',
    );
    expect(said(new ProviderError('bad-request', 'Bad request'), openai, false, 'pasting')).toBe(
      'OpenAI couldn’t handle that request. Try again, or choose another model with “Change” first.',
    );
  });

  it('says where to paste a refused key again, from wherever the person is', () => {
    const refused = new ProviderError('auth', 'Incorrect API key.');
    const openai = connection('openai');
    const title = 'OpenAI didn’t accept the key.';

    expect(said(refused, openai, false, 'row')).toBe(
      `${title} Check that the whole key was copied, then paste it again with “Change key”.`,
    );
    // In "Change model", the way to paste one is behind the dialog, on the row.
    expect(said(refused, openai, false, 'listing')).toBe(
      `${title} Paste the key again with “Change key”, on its row.`,
    );
    expect(said(refused, openai, false, 'choosing')).toBe(
      `${title} Paste the key again with “Change key”, on its row.`,
    );
  });

  it('never says to paste a key where none was pasted', () => {
    const refused = new ProviderError('auth', 'Refused.');

    // The key "Connect with OpenRouter" made was signed in for: it's connected again.
    expect(said(refused, connection('openrouter', { id: FREE_CONNECTION_ID }), false, 'row')).toBe(
      'OpenRouter didn’t accept the key. Remove it, then connect OpenRouter again with “Connect another AI”.',
    );
    // The ChatGPT plan's is a sign-in that ended, said as the AI layer says it.
    expect(said(refused, connection('chatgpt'), false, 'row')).toBe(
      'Your ChatGPT sign-in has ended. Sign in again to keep using your ChatGPT plan in fillfree.',
    );
  });

  it('says a no to the browser’s question plainly, whatever else is true, and what to do', () => {
    const denied = new SiteAccessDenied(['https://auth.openai.com/*', 'https://api.openai.com/*']);

    // Even with the minute run out while the browser's question was open.
    expect(said(denied, connection('chatgpt'), true, 'row')).toBe(
      'fillfree can’t reach ChatGPT yet. Your browser asks before fillfree talks to auth.openai.com and api.openai.com. Try again, and choose Allow.',
    );
    expect(
      said(new SiteAccessDenied(['http://localhost/*']), connection('ollama'), false, 'pasting'),
    ).toBe(
      'fillfree can’t reach Ollama yet. Your browser asks before fillfree talks to localhost. Try again, and choose Allow.',
    );
  });

  it('gives each failure the code of what happened, wherever it’s said', () => {
    const openai = connection('openai');
    const code = (error: unknown, late = false) =>
      (['row', 'choosing', 'listing', 'pasting'] as const).map(
        (where) => failureWords(error, openai, late, where).code,
      );

    expect(code(new ProviderError('overloaded', 'Service busy'))).toEqual(Array(4).fill('E208'));
    expect(code(new ProviderError('auth', 'Incorrect API key.'))).toEqual(Array(4).fill('E203'));
    expect(code(new ProviderError('model-not-found', 'No such model.'))).toEqual(
      Array(4).fill('E213'),
    );
    expect(code(new Error('aborted'), true)).toEqual(Array(4).fill('E219'));
    expect(code(new SiteAccessDenied(['https://api.openai.com/*']), true)).toEqual(
      Array(4).fill('E501'),
    );
  });

  it('names a server by where it is, and by the name the person gave it', () => {
    const server = connection('compatible', {
      label: 'Work',
      baseUrl: 'https://llm.example.com/v1',
    });

    expect(refOf(server)).toEqual({ kind: 'compatible', label: 'Work', host: 'llm.example.com' });
    expect(refOf(connection('openai'))).toEqual({ kind: 'openai' });
    // An address that can't be read is named as it was written.
    expect(refOf(connection('local', { baseUrl: 'not an address' })).host).toBe('not an address');
  });
});
