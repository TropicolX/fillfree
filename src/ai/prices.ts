import type { ProviderKind } from './providers';

/*
 * What a model's tokens cost on a paid connection, from each provider's own price page, so
 * fillfree can say about what a request costs before it's sent. Standard rates for text, in US
 * dollars a million tokens. A model that isn't here has no price, and none is guessed for it.
 * Anthropic's rates were read from its models page and OpenAI's from its price page, both on
 * 2026-12-11.
 */

/** A model's rates, in US dollars a million tokens, for requests up to `upTo` tokens long. */
export interface TokenPrice {
  input: number;
  output: number;
  /** The longest request these rates are for, in tokens, where longer ones cost more. */
  upTo?: number;
}

const ANTHROPIC = new Map<string, TokenPrice>([
  ['claude-fable-5-2', { input: 8, output: 40 }],
  ['claude-fable-5-1', { input: 10, output: 50 }],
  ['claude-fable-5', { input: 10, output: 50 }],
  ['claude-opus-5-5', { input: 4, output: 20 }],
  ['claude-opus-5', { input: 5, output: 25 }],
  ['claude-opus-4-8', { input: 5, output: 25 }],
  ['claude-sonnet-5-5', { input: 2, output: 10 }],
  ['claude-sonnet-5', { input: 2, output: 10 }],
  ['claude-haiku-5-5', { input: 0.1, output: 0.5, upTo: 100_000 }],
]);

/** OpenAI's rates up to 272,000 tokens a request, past which they double or so. */
const SHORT = 272_000;
const OPENAI = new Map<string, TokenPrice>(
  (
    [
      ['gpt-6.2-astra', 8, 40],
      ['gpt-6.2-sol', 2, 10],
      ['gpt-6-astra', 10, 50],
      ['gpt-6.1-sol', 2, 10],
      ['gpt-6.1-terra', 1, 5],
      ['gpt-6-sol', 2, 10],
      ['gpt-6-luna', 0.1, 0.5],
      ['gpt-5.6-sol', 5, 30],
      ['gpt-5.6-terra', 2, 12],
      ['gpt-5.6-luna', 0.2, 1.2],
      ['gpt-5.5', 5, 30],
      ['gpt-5.5-pro', 30, 180],
      ['gpt-5.4', 2.5, 15],
      ['gpt-5.4-pro', 30, 180],
      ['gpt-5.4-mini', 0.75, 4.5],
      ['gpt-5.4-nano', 0.2, 1.25],
      ['gpt-5.2', 1.75, 14],
      ['gpt-5.2-pro', 21, 168],
      ['gpt-5.1', 1.25, 10],
      ['gpt-4.1', 2, 8],
      ['gpt-4.1-mini', 0.4, 1.6],
      ['gpt-4o', 2.5, 10],
      ['gpt-4o-mini', 0.15, 0.6],
    ] as const
  ).map(([model, input, output]) => [model, { input, output, upTo: SHORT }]),
);

/** A model's name without the date of a snapshot: "gpt-4o-2024-08-06" is "gpt-4o". */
const undated = (model: string) => model.replace(/-(?:\d{8}|\d{4}-\d{2}-\d{2})$/, '');

/**
 * The rates of a model on a connection of this kind, where its provider's price page gives them:
 * Anthropic's and OpenAI's own models, and theirs through an OpenRouter key, which charges what
 * they do ("anthropic/claude-opus-5.5", "openai/gpt-5.4"). None for any other model or kind.
 */
export function priceOf(kind: ProviderKind, model: string): TokenPrice | undefined {
  const id = undated(model.trim().toLowerCase());
  if (kind === 'anthropic') return ANTHROPIC.get(id);
  if (kind === 'openai') return OPENAI.get(id);
  if (kind !== 'openrouter') return undefined;
  const [vendor, name = ''] = id.split('/');
  if (vendor === 'anthropic') return ANTHROPIC.get(name.replace(/\./g, '-'));
  return vendor === 'openai' ? OPENAI.get(name) : undefined;
}

/**
 * What a request costs at these rates, in US dollars, for the tokens it sends and gets back; none
 * where it's longer than the rates are for.
 */
export function requestCost(
  price: TokenPrice,
  inputTokens: number,
  outputTokens: number,
): number | undefined {
  if (price.upTo !== undefined && inputTokens > price.upTo) return undefined;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
