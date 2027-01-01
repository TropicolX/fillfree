import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactText, REDACTED } from '../lib/redact';
import { room } from '../storage/room';
import { writesStopWith } from '../storage/room.fixture';
import { SecretStore } from './secret-store';

let store: SecretStore;
beforeEach(() => {
  store = new SecretStore(crypto.randomUUID());
});
afterEach(async () => {
  await store.deleteAll();
});

const KEY = 'gemini-test-value-not-a-real-key';

describe('SecretStore', () => {
  it('saves, reads and deletes a secret', async () => {
    await store.set('provider:gemini:api-key', KEY);
    expect(await store.get('provider:gemini:api-key')).toBe(KEY);
    await store.delete('provider:gemini:api-key');
    expect(await store.get('provider:gemini:api-key')).toBeUndefined();
  });

  it('says so when the computer has no room to keep one', async () => {
    const back = writesStopWith('QuotaExceededError');
    await expect(store.set('provider:gemini:api-key', KEY)).rejects.toThrow();
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(true);
    });
    back();

    await store.set('provider:gemini:api-key', KEY);
    await vi.waitFor(() => {
      expect(room.isFull()).toBe(false);
    });
  });

  it('lists names without values', async () => {
    await store.set('provider:gemini:api-key', KEY);
    await store.set('provider:chatgpt:tokens', '{"access":"not-a-real-token"}');
    expect((await store.names()).sort()).toEqual([
      'provider:chatgpt:tokens',
      'provider:gemini:api-key',
    ]);
  });

  it('keeps saved values out of logs until they are deleted', async () => {
    await store.set('provider:local:api-key', KEY);
    expect(redactText(`calling with ${KEY}`)).toBe(`calling with ${REDACTED}`);
    await store.delete('provider:local:api-key');
    expect(redactText(`calling with ${KEY}`)).toBe(`calling with ${KEY}`);
  });

  it('keeps hiding a value that another saved secret still holds', async () => {
    await store.set('provider:openai:api-key', KEY);
    await store.set('provider:openrouter:api-key', KEY);
    await store.delete('provider:openai:api-key');
    expect(redactText(`calling with ${KEY}`)).toBe(`calling with ${REDACTED}`);
  });

  it('deletes everything and keeps working, empty', async () => {
    await store.set('provider:gemini:api-key', KEY);
    await store.deleteAll();
    expect(await store.names()).toEqual([]);
    await store.set('provider:openai:api-key', 'openai-test-value-not-real');
    expect(await store.names()).toEqual(['provider:openai:api-key']);
  });
});
