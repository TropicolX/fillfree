import { z } from 'zod';
import { PROVIDER_KINDS } from './providers';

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

/** Where a connection's API key is kept in the secret store. */
export const keyName = (id: string): string => `provider:${id}:api-key`;
