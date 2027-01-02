import { z } from 'zod';
import { PROVIDER_KINDS, type ProviderKind } from './providers';

/*
 * One AI the person connected (SPEC 2.3), as settings keep it. Its API key, when it has one, is in
 * the secret store under `keyName(id)`, so exporting settings never includes it.
 */

/**
 * The connection Connect with OpenRouter makes. Connecting again replaces it; a pasted OpenRouter
 * key is a connection of its own (`openrouter`).
 */
export const FREE_CONNECTION_ID = 'openrouter-free';

/**
 * What Chrome's built-in AI goes by where it takes light tasks without being connected (SPEC 2.3:
 * "a bonus"), as the usage log names it.
 */
export const ON_DEVICE_ID = 'chrome-ai-on-device';

export const CapabilitiesSchema = z.object({
  strong: z.boolean(),
  structured: z.boolean(),
  streaming: z.boolean(),
  contextTokens: z.number().int().positive(),
});

export const ConnectionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(PROVIDER_KINDS),
  /** The person's own name for it ("Work OpenRouter"). */
  label: z.string().optional(),
  /** The model's id, or for ChatGPT its slug. */
  model: z.string().min(1),
  /** For local servers, OpenRouter and other OpenAI-compatible endpoints. */
  baseUrl: z.url().optional(),
  capabilities: CapabilitiesSchema,
  /**
   * Whether it was given a key, for a server that may ask for none: the key isn't in a backup, so
   * this is what says one is missing.
   */
  keyed: z.boolean().optional(),
});
export type Connection = z.infer<typeof ConnectionSchema>;

/**
 * The connections setting. An entry this version can't read is left out rather than losing the
 * rest, so a future change to one kind never wipes every connection.
 */
export const ConnectionListSchema = z.array(z.unknown()).transform((entries) =>
  entries.flatMap((entry) => {
    const parsed = ConnectionSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  }),
);

/** Whether a kind's connections send a key: the person's or fillfree's own, one a server may ask for, or none. */
export const KEY_KEPT: Readonly<Record<ProviderKind, 'always' | 'maybe' | 'never'>> = {
  chatgpt: 'never',
  desktop: 'always',
  gemini: 'always',
  'chrome-ai': 'never',
  ollama: 'never',
  'lm-studio': 'never',
  local: 'maybe',
  openai: 'always',
  anthropic: 'always',
  openrouter: 'always',
  compatible: 'maybe',
};

/** Where a connection's API key is kept in the secret store. */
export const keyName = (id: string): string => `provider:${id}:api-key`;
