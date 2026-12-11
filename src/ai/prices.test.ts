import { describe, expect, it } from 'vitest';
import { priceOf, requestCost } from './prices';

describe('a model’s price', () => {
  it('is its provider’s rates, by the model’s name or a dated snapshot of it', () => {
    expect(priceOf('anthropic', 'claude-opus-5-5')).toEqual({ input: 4, output: 20 });
    expect(priceOf('openai', 'gpt-4o-2024-08-06')).toEqual({
      input: 2.5,
      output: 10,
      upTo: 272_000,
    });
    expect(priceOf('anthropic', 'claude-sonnet-5-20260301')).toEqual({ input: 2, output: 10 });
  });

  it('tells a model from a smaller one whose name starts the same', () => {
    expect(priceOf('openai', 'gpt-5.4')?.input).toBe(2.5);
    expect(priceOf('openai', 'gpt-5.4-mini')?.input).toBe(0.75);
    expect(priceOf('openai', 'gpt-5.4-nano')?.input).toBe(0.2);
  });

  it('is the maker’s rates for its model through an OpenRouter key', () => {
    expect(priceOf('openrouter', 'anthropic/claude-opus-5.5')).toEqual({ input: 4, output: 20 });
    expect(priceOf('openrouter', 'openai/gpt-5.4-mini')?.output).toBe(4.5);
    expect(priceOf('openrouter', 'meta-llama/llama-4-maverick')).toBeUndefined();
  });

  it('is none for a model the price pages don’t give, or a kind with no price list here', () => {
    expect(priceOf('anthropic', 'claude-opus-4-6')).toBeUndefined();
    expect(priceOf('anthropic', 'constructor')).toBeUndefined();
    expect(priceOf('ollama', 'claude-opus-5-5')).toBeUndefined();
    expect(priceOf('compatible', 'gpt-4o')).toBeUndefined();
  });
});

describe('what a request costs', () => {
  it('is its tokens at the model’s rates, in dollars', () => {
    expect(requestCost({ input: 4, output: 20 }, 4_000, 1_200)).toBeCloseTo(0.04);
  });

  it('is none past the length the rates are for', () => {
    expect(requestCost({ input: 0.1, output: 0.5, upTo: 100_000 }, 100_001, 10)).toBeUndefined();
  });
});
