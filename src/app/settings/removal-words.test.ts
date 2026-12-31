import { describe, expect, it } from 'vitest';
import type { Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { removalWords } from './removal-words';

const connection = (kind: Connection['kind'], id: string = kind): Connection => ({
  id,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
});

const NONE: ReadonlySet<string> = new Set();
const alone = (target: Connection) =>
  removalWords(target, { all: [target], inUse: target.id, signedOut: NONE });

describe('what removing a connection says', () => {
  it.each([
    ['gemini', 'fillfree forgets it and deletes its key from this computer.'],
    ['openai', 'fillfree forgets it and deletes its key from this computer.'],
    ['anthropic', 'fillfree forgets it and deletes its key from this computer.'],
    ['openrouter', 'fillfree forgets it and deletes its key from this computer.'],
    ['compatible', 'fillfree forgets it, and its key if it has one.'],
    ['local', 'fillfree forgets it, and its key if it has one.'],
    ['ollama', 'fillfree forgets it.'],
    ['lm-studio', 'fillfree forgets it.'],
    ['chrome-ai', 'fillfree forgets it.'],
  ] as const)('says what goes with a %s connection, by whether it keeps a key', (kind, forgets) => {
    expect(alone(connection(kind))).toMatchObject({
      title: 'Remove this AI?',
      body: `${forgets} You can connect it again any time.`,
      action: 'Remove',
    });
  });

  it('signs out of the ChatGPT plan, where it removes the others', () => {
    expect(alone(connection('chatgpt'))).toMatchObject({
      title: 'Sign out of ChatGPT?',
      action: 'Sign out',
      doing: 'Signing out…',
    });
  });

  it('only removes a ChatGPT plan that’s signed out already', () => {
    const plan = connection('chatgpt');
    const out = { all: [plan], inUse: undefined, signedOut: new Set(['chatgpt']) };
    expect(removalWords(plan, out)).toMatchObject({ title: 'Remove this AI?', action: 'Remove' });
  });

  it('says the free OpenRouter key stays in the person’s account until they delete it there', () => {
    expect(alone(connection('openrouter', FREE_CONNECTION_ID)).body).toBe(
      'fillfree forgets it and deletes its copy of the key. The key itself stays in your OpenRouter account, named “fillfree”, until you delete it there. You can connect it again any time.',
    );
  });

  it('says what fillfree uses afterwards: the next one, or what still works with none', () => {
    const [gemini, ollama] = [connection('gemini'), connection('ollama')];
    const both = [gemini, ollama];

    expect(removalWords(gemini, { all: both, inUse: 'gemini', signedOut: NONE }).after).toBe(
      'fillfree will use Ollama instead.',
    );
    // Removing one that isn't in use changes nothing else, so nothing more is said.
    expect(removalWords(ollama, { all: both, inUse: 'gemini', signedOut: NONE }).after).toBe('');
    // One that's signed out can't take over.
    expect(
      removalWords(gemini, { all: both, inUse: 'gemini', signedOut: new Set(['ollama']) }).after,
    ).toBe(alone(gemini).after);
    expect(alone(gemini).after).toBe(
      'With no AI connected, fillfree still fills everything it knows and asks you the rest.',
    );
  });
});
