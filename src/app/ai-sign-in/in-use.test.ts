import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { putInUse, takesOver } from './in-use';
import { wayBackTo } from './way-back';
import { LARK } from './way-in.fixture';

/* What becomes of an AI just connected, and the way back to one that's signed out. */

vi.mock('../../ai/chatgpt/browser-account', () => ({ chatGptAccount: () => ({}) }));

const CHROME = { ...LARK, id: 'chrome-ai', kind: 'chrome-ai' } as const;
const waits = new ProviderError('overloaded', 'Busy.');

describe('an AI just connected', () => {
  it.each([
    ['one that answered', { connection: LARK }, true],
    ['one that can’t answer yet', { connection: LARK, waits }, false],
    ['Chrome’s own, which does the small tasks', { connection: CHROME }, false],
  ])('is what fillfree uses from here on, or not: %s', async (_, made, isIt) => {
    expect(takesOver(made)).toBe(isIt);
    const makeDefault = vi.fn(() => Promise.resolve());
    await putInUse({ makeDefault }, made);
    expect(makeDefault.mock.calls).toEqual(isIt ? [[LARK.id]] : []);
  });

  it('is connected all the same where that couldn’t be kept', async () => {
    const makeDefault = () => Promise.reject(new Error('No room.'));
    await expect(putInUse({ makeDefault }, { connection: LARK })).resolves.toBeUndefined();
  });
});

describe('the way back to one that’s signed out', () => {
  const pageOf = (kind: 'chatgpt' | 'openrouter' | 'local', id: string) =>
    wayBackTo({ ...LARK, id, kind })?.steps[0]?.words;

  it('is its own company’s page', () => {
    expect(pageOf('chatgpt', 'chatgpt')).toBe('Sign in on OpenAI’s page');
    expect(pageOf('openrouter', 'openrouter-free')).toBe('Sign in on OpenRouter’s page');
  });

  it('is none for a key, which has to be pasted', () => {
    expect(pageOf('openrouter', 'openrouter')).toBeUndefined();
    expect(pageOf('local', 'local')).toBeUndefined();
  });
});
