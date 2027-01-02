import { describe, expect, it } from 'vitest';
import { AI_ERRORS } from '../errors/ai';
import { aiWords, CHATGPT_MANAGE_USAGE, describeError, waitPhrase } from './error-messages';
import { ProviderError, type ProviderErrorKind } from './errors';
import { PROVIDER_KINDS, type ProviderRef } from './providers';

const KINDS: ProviderErrorKind[] = [
  'auth',
  'rate-limit',
  'quota',
  'overloaded',
  'network',
  'timeout',
  'cancelled',
  'bad-request',
  'model-not-found',
  'refused',
  'invalid-output',
  'too-large',
  'unavailable',
];

const err = (kind: ProviderErrorKind, retryAfterMs?: number) =>
  new ProviderError(kind, kind, retryAfterMs === undefined ? {} : { retryAfterMs });

describe('describeError', () => {
  it.each(PROVIDER_KINDS)('has words for every failure of %s, in fillfree voice', (kind) => {
    for (const errorKind of KINDS) {
      const { title, body, action } = describeError(err(errorKind), { kind });
      expect(title.length).toBeGreaterThan(3);
      expect(body.length).toBeGreaterThan(10);
      // DESIGN.md section 4: no em or en dashes, no exclamation marks, full stops on sentences,
      // and sentence case: each sentence and each label starts with a capital, but "fillfree".
      expect(`${title} ${body}`).not.toMatch(/[\u2013\u2014!]/);
      expect(body).toMatch(/[.?]$/);
      for (const sentence of [title, ...body.split(/(?<=[.?]) /), action?.label ?? 'Ok']) {
        if (!sentence.startsWith('fillfree')) expect(sentence[0]).toBe(sentence[0]?.toUpperCase());
      }
    }
  });

  it.each(PROVIDER_KINDS)(
    'gives every failure of %s its code from the table, and a stop none',
    (kind) => {
      const codes = new Set(Object.values(AI_ERRORS).map(({ code }) => code));
      for (const errorKind of KINDS) {
        const { code } = describeError(err(errorKind), { kind });
        if (errorKind === 'cancelled') expect(code).toBeUndefined();
        else expect(codes).toContain(code);
      }
      expect(describeError(err('quota'), { kind: 'gemini' }).code).toBe('E206');
      expect(describeError(err('network'), { kind: 'ollama' }).code).toBe('E209');
      expect(describeError(err('network'), { kind: 'anthropic' }).code).toBe('E210');
    },
  );

  it.each([
    ['unavailable', 'closed', 'Claude isn’t open', 'retry'],
    ['unavailable', 'away', 'Claude isn’t answering for fillfree', 'settings'],
    ['unavailable', 'stopped', 'Claude stopped partway', 'retry'],
    ['unavailable', 'passed-over', 'Claude didn’t answer that one', 'retry'],
    ['unavailable', 'older', 'Claude has an older fillfree', 'settings'],
    ['auth', 'refused', 'Claude doesn’t know this fillfree any more', 'settings'],
  ] as const)(
    'tells why Claude’s own app didn’t answer, and what to do: %s, %s',
    (kind, code, title, action) => {
      const error = new ProviderError(kind, kind, { code });
      expect(describeError(error, { kind: 'desktop' })).toMatchObject({
        title,
        action: { kind: action },
      });
    },
  );

  it('sends a ChatGPT usage limit to "Manage usage", as OpenAI asks', () => {
    expect(describeError(err('quota'), { kind: 'chatgpt' }).action).toEqual({
      kind: 'link',
      label: 'Manage usage',
      href: CHATGPT_MANAGE_USAGE,
    });
  });

  it("explains a ChatGPT account that can't use its plan, without a sign-in that can't help", () => {
    const notEligible = new ProviderError('auth', 'not eligible', {
      code: 'subscription_sharing_user_not_eligible',
    });
    const words = describeError(notEligible, { kind: 'chatgpt' });

    expect(words.title).toBe('This ChatGPT account can’t use its plan here');
    expect(words.action).toMatchObject({ kind: 'settings' });
    expect(`${words.title} ${words.body}`).not.toMatch(/[\u2013\u2014!]/);
  });

  it('asks for a new ChatGPT sign-in, not a key, when it ends', () => {
    expect(describeError(err('auth'), { kind: 'chatgpt' }).action).toMatchObject({
      kind: 'sign-in',
      label: 'Continue with ChatGPT',
    });
  });

  it('says how long to wait when the provider said', () => {
    expect(describeError(err('rate-limit', 26_000), { kind: 'gemini' }).body).toContain(
      'Try again in 26 seconds.',
    );
  });

  it('names a local server and where fillfree looked for it', () => {
    const ref: ProviderRef = { kind: 'ollama', host: 'localhost:11434' };
    expect(describeError(err('network'), ref)).toMatchObject({
      title: 'fillfree couldn’t reach Ollama at localhost:11434',
      body: 'Check that Ollama is running, then try again.',
    });
  });

  it("uses the user's own label for a connection when there is one, starting with a capital", () => {
    const { title } = describeError(err('overloaded'), { kind: 'openrouter', label: 'work key' });
    expect(title).toBe('Work key is busy right now');
    expect(describeError(err('overloaded'), { kind: 'local' }).title).toBe(
      'Your local model server is busy right now',
    );
  });
});

describe('aiWords', () => {
  it('says one of the AI’s failures by name, where the place knows which it is', () => {
    expect(
      aiWords('siteNotAllowed', { name: 'Gemini', sites: 'generativelanguage.googleapis.com' }),
    ).toEqual({
      code: 'E501',
      title: 'fillfree can’t reach Gemini yet',
      body: 'Your browser asks before fillfree talks to generativelanguage.googleapis.com. Try again, and choose Allow.',
    });
    // With no site named, the AI's name stands for it.
    expect(aiWords('siteNotAllowed', { name: 'OpenAI' }).body).toBe(
      'Your browser asks before fillfree talks to OpenAI. Try again, and choose Allow.',
    );
    expect(aiWords('signInUnfinished', { name: 'OpenRouter' })).toEqual({
      code: 'E222',
      title: 'The sign-in didn’t finish',
      body: 'Try again. If it keeps happening, OpenRouter may be having trouble.',
    });
    expect(aiWords('freeRequestsUsed', { name: 'OpenRouter', wait: '01:00' })).toEqual({
      code: 'E226',
      title: 'Today’s free requests on OpenRouter are used up',
      body: 'They come back at 01:00.',
    });
  });
});

describe('waitPhrase', () => {
  it('reads naturally', () => {
    expect(waitPhrase(1_000)).toBe('1 second');
    expect(waitPhrase(26_400)).toBe('27 seconds');
    expect(waitPhrase(3 * 60_000)).toBe('about 3 minutes');
    expect(waitPhrase(89 * 60_000)).toBe('about 89 minutes');
    expect(waitPhrase(90 * 60_000)).toBe('about 2 hours');
    expect(waitPhrase(8 * 3_600_000)).toBe('about 8 hours');
  });
});
