import { describe, expect, it } from 'vitest';
import type { Connection } from './connection';
import { DEFAULT_CAPABILITIES, type Trial } from './connections';
import { ProviderError, type ProviderErrorKind } from './errors';
import { firstToAnswer } from './first-to-answer';
import { scriptedProvider } from './scripted-provider';

const named = (model: string): Connection => ({
  ...{ id: 'theirs', kind: 'openrouter', model },
  capabilities: DEFAULT_CAPABILITIES.openrouter,
});

const KINDS = [
  ...['auth', 'cancelled', 'quota', 'network', 'overloaded', 'model-not-found'],
] as ProviderErrorKind[];

/** What each model answers, in order, or the kind of failure it has. */
function trying(answers: Readonly<Record<string, string>>, trial?: Trial, signal?: AbortSignal) {
  const tried: string[] = [];
  const saved: string[] = [];
  const made = firstToAnswer(Object.keys(answers).map(named), {
    providerOf: ({ model }) => {
      tried.push(model);
      const answer = answers[model] ?? '';
      const failure = KINDS.find((kind) => kind === answer);
      return Promise.resolve(
        scriptedProvider([
          failure ? { error: new ProviderError(failure, 'Not this time.') } : { text: answer },
        ]),
      );
    },
    save: ({ model }) => {
      saved.push(model);
      return Promise.resolve();
    },
    ...{ trial, signal },
  });
  return { made, tried, saved };
}

describe('the first model that answers', () => {
  it('is kept, with what it wrote where it was asked for something', async () => {
    const trial: Trial = {
      messages: [{ role: 'user', content: 'Tell us a little about yourself.' }],
      keep: (answer) => answer.toUpperCase(),
    };
    const { made, tried, saved } = trying({ 'lark-1': 'overloaded', 'lark-8b': 'hello' }, trial);
    await expect(made).resolves.toEqual({ connection: named('lark-8b'), wrote: 'HELLO' });
    expect(tried).toEqual(['lark-1', 'lark-8b']);
    expect(saved).toEqual(['lark-8b']);
  });

  it.each(['quota', 'network'] as const)(
    'where it’s the %s, tries no other and keeps the sign-in, saying why',
    async (kind) => {
      const { made, tried, saved } = trying({ 'lark-1': kind, 'lark-8b': 'hello' });
      await expect(made).resolves.toMatchObject({
        connection: { model: 'lark-1' },
        waits: { kind },
      });
      expect(tried).toEqual(['lark-1']);
      expect(saved).toEqual(['lark-1']);
    },
  );

  it.each(['auth', 'cancelled'] as const)('keeps nothing where it’s %s', async (kind) => {
    const { made, saved } = trying({ 'lark-1': kind, 'lark-8b': 'hello' });
    await expect(made).rejects.toMatchObject({ kind });
    expect(saved).toEqual([]);
  });

  it('keeps nothing where it’s stopped just as it answers', async () => {
    const controller = new AbortController();
    const trial: Trial = {
      messages: [{ role: 'user', content: 'Tell us a little about yourself.' }],
      keep: (answer) => {
        controller.abort();
        return answer;
      },
    };
    const { made, saved } = trying({ 'lark-1': 'hello' }, trial, controller.signal);
    await expect(made).rejects.toMatchObject({ kind: 'cancelled' });
    expect(saved).toEqual([]);
  });

  it('tries three at most, and keeps the first for when one can answer', async () => {
    const busy = { a: 'overloaded', b: 'overloaded', c: 'overloaded', d: 'hello' };
    const { made, tried, saved } = trying(busy);
    await expect(made).resolves.toMatchObject({ waits: { kind: 'overloaded' } });
    expect(tried).toEqual(['a', 'b', 'c']);
    expect(saved).toEqual(['a']);
  });

  it('keeps one that’s only busy before one that’s gone', async () => {
    const gone = trying({ 'lark-1': 'model-not-found', 'lark-8b': 'overloaded' });
    await expect(gone.made).resolves.toMatchObject({ connection: { model: 'lark-8b' } });
    const all = trying({ 'lark-1': 'model-not-found', 'lark-8b': 'model-not-found' });
    await expect(all.made).resolves.toMatchObject({
      connection: { model: 'lark-1' },
      waits: { kind: 'model-not-found' },
    });
  });
});
