import { describe, expect, it } from 'vitest';
import { ON_DEVICE_ID, type Connection } from '../../ai/connection';
import { DEFAULT_CAPABILITIES } from '../../ai/connections';
import { connectionName, connectionNameInSentence, removedName } from './connection-name';

const connection = (kind: Connection['kind'], id: string = kind, label?: string): Connection => ({
  id,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
  ...(label === undefined ? {} : { label }),
});

describe('a connection’s name in settings', () => {
  it('says what was connected, as the AI step does', () => {
    expect(connectionName(connection('openrouter', 'openrouter-free'))).toBe(
      'Free AI with OpenRouter',
    );
    expect(connectionName(connection('openrouter'))).toBe('Your OpenRouter key');
    expect(connectionName(connection('chatgpt'))).toBe('Your ChatGPT plan');
    expect(connectionName(connection('chrome-ai'))).toBe('Chrome’s built-in AI');
    expect(connectionName(connection('ollama'))).toBe('Ollama');
  });

  it('uses the person’s own name for it, when they gave one', () => {
    expect(connectionName(connection('openai', 'openai', 'Work key'))).toBe('Work key');
    expect(connectionName(connection('openai', 'openai', '  '))).toBe('Your OpenAI key');
  });

  it('reads inside a sentence: "your" in lower case, their own name as they wrote it', () => {
    expect(connectionNameInSentence(connection('gemini'))).toBe('your Gemini key');
    expect(connectionNameInSentence(connection('chatgpt'))).toBe('your ChatGPT plan');
    expect(connectionNameInSentence(connection('openrouter', 'openrouter-free'))).toBe(
      'the free AI with OpenRouter',
    );
    expect(connectionNameInSentence(connection('chrome-ai'))).toBe('Chrome’s built-in AI');
    expect(connectionNameInSentence(connection('ollama'))).toBe('Ollama');
    expect(connectionNameInSentence(connection('openai', 'openai', 'Your work key'))).toBe(
      'Your work key',
    );
  });

  it('names one that’s gone by what it was, the free one as the free one', () => {
    expect(removedName('openai', 'openai')).toBe('Your OpenAI key, removed');
    expect(removedName('chatgpt', 'chatgpt')).toBe('Your ChatGPT plan, removed');
    // By its ID: its kind alone would call it a key of theirs.
    expect(removedName('openrouter-free', 'openrouter')).toBe('Free AI with OpenRouter, removed');
    expect(removedName('openrouter', 'openrouter')).toBe('Your OpenRouter key, removed');
  });

  it('names Chrome’s built-in AI where it took light tasks without being connected', () => {
    expect(removedName(ON_DEVICE_ID, 'chrome-ai')).toBe('Chrome’s built-in AI');
    expect(removedName('chrome-ai', 'chrome-ai')).toBe('Chrome’s built-in AI, removed');
  });
});
