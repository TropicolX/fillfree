import { z } from 'zod';
import { errorFromResponse, ProviderError, toProviderError } from './errors';
import type { ProviderKind } from './providers';

/*
 * The models a person's account or server offers, for choosing one when they connect it. Each list
 * comes from the provider itself, so it's never out of date; fillfree only leaves out what can't
 * write text, and keeps the provider's order.
 */

export interface ModelChoice {
  id: string;
  /** How the provider names it, where it does. */
  name: string;
  /** The most input it takes, in tokens, where the provider says. */
  contextTokens?: number;
}

export interface ListOptions {
  /** The person's key, for the providers that need one to list. */
  apiKey?: string | undefined;
  /** Where an OpenAI-compatible server answers, up to and including its version (`.../v1`). */
  baseUrl?: string | undefined;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

/** The kinds whose models come from an OpenAI-compatible `/models` list. */
type Compatible = 'ollama' | 'lm-studio' | 'local' | 'compatible';
type Listable = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | Compatible;

/** OpenAI families that don't write text: embeddings, speech, images, moderation. */
const NOT_TEXT = /embedding|whisper|tts|transcribe|dall-e|gpt-image|moderation|audio|realtime/;

export async function listModels(kind: Listable, options: ListOptions): Promise<ModelChoice[]> {
  switch (kind) {
    case 'anthropic':
      return anthropicModels(options);
    case 'openai': {
      const { data } = shaped(
        DataList,
        await getJson('https://api.openai.com/v1/models', bearer(options), options),
      );
      return data.filter(({ id }) => !NOT_TEXT.test(id)).map(({ id }) => ({ id, name: id }));
    }
    case 'gemini':
      return geminiModels(options);
    case 'openrouter': {
      const { data } = shaped(
        DataList,
        await getJson('https://openrouter.ai/api/v1/models', {}, options),
      );
      return data.map(({ id, name, context_length }) => ({
        id,
        name: name ?? id,
        ...(context_length ? { contextTokens: context_length } : {}),
      }));
    }
    case 'ollama':
    case 'lm-studio':
    case 'local':
    case 'compatible': {
      if (!options.baseUrl) throw new ProviderError('bad-request', 'The server needs an address.');
      const url = `${options.baseUrl.replace(/\/$/, '')}/models`;
      const { data } = shaped(DataList, await getJson(url, bearer(options), options));
      return data.map(({ id }) => ({ id, name: id }));
    }
  }
}

/** Whether an OpenRouter model is one of its free ones: their IDs end in ":free". */
export const isFreeOpenRouterModel = (id: string): boolean => id.endsWith(':free');

/** A free OpenRouter model, and whether it takes a strict JSON schema. */
export interface FreeModel extends ModelChoice {
  structured: boolean;
}

/**
 * OpenRouter's free models that this person's account can use (SPEC 2.3): the account's own list
 * (`/models/user`, which leaves out what its privacy settings don't allow), kept to the free ones,
 * whose IDs end in ":free". Free models come and go, so none is ever named in the code: OpenRouter
 * orders them, most used first, as a sign of which are good and up. Those that take a strict JSON
 * schema (`structured_outputs`) come first, since most of fillfree's tasks ask for one.
 */
export async function freeOpenRouterModels(options: ListOptions): Promise<FreeModel[]> {
  const { data } = shaped(
    OpenRouterList,
    await getJson(
      'https://openrouter.ai/api/v1/models/user?sort=most-popular',
      bearer(options),
      options,
    ),
  );
  const free = data
    .filter(({ id }) => isFreeOpenRouterModel(id))
    .map(({ id, name, context_length, supported_parameters }) => ({
      id,
      name: name ?? id,
      ...(context_length ? { contextTokens: context_length } : {}),
      structured: supported_parameters?.includes('structured_outputs') ?? false,
    }));
  return [
    ...free.filter(({ structured }) => structured),
    ...free.filter(({ structured }) => !structured),
  ];
}

const OpenRouterList = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullish(),
      context_length: z.number().nullish(),
      supported_parameters: z.array(z.string()).nullish(),
    }),
  ),
});

const DataList = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullish(),
      context_length: z.number().nullish(),
    }),
  ),
});

const GeminiPage = z.object({
  models: z
    .array(
      z.object({
        name: z.string(),
        displayName: z.string().nullish(),
        inputTokenLimit: z.number().nullish(),
        supportedGenerationMethods: z.array(z.string()).nullish(),
      }),
    )
    .optional(),
  nextPageToken: z.string().optional(),
});

/** Gemini's models that can generate text, across every page of its list. */
async function geminiModels(options: ListOptions): Promise<ModelChoice[]> {
  const models: ModelChoice[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const page = shaped(
      GeminiPage,
      await getJson(url.href, { 'x-goog-api-key': options.apiKey ?? '' }, options),
    );
    for (const model of page.models ?? []) {
      if (!model.supportedGenerationMethods?.includes('generateContent')) continue;
      models.push({
        id: model.name.replace(/^models\//, ''),
        name: model.displayName ?? model.name,
        ...(model.inputTokenLimit ? { contextTokens: model.inputTokenLimit } : {}),
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return models;
}

/**
 * Claude's active models, through Anthropic's SDK, as fillfree calls Claude everywhere. The SDK
 * loads only here and when a Claude connection is made, since it's most of what the AI layer weighs.
 */
async function anthropicModels(options: ListOptions): Promise<ModelChoice[]> {
  const [{ default: Anthropic }, { fromClaude }] = await Promise.all([
    import('@anthropic-ai/sdk'),
    import('./adapters/anthropic'),
  ]);
  const client = new Anthropic({
    apiKey: options.apiKey ?? '',
    // The person's own key, sent only to Anthropic.
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const models: ModelChoice[] = [];
  try {
    for await (const model of client.models.list()) {
      // Retired models fail, and deprecated ones are closed to new users.
      if (model.lifecycle !== 'active') continue;
      models.push({
        id: model.id,
        name: model.display_name,
        ...(model.max_input_tokens ? { contextTokens: model.max_input_tokens } : {}),
      });
    }
  } catch (error) {
    throw fromClaude(error);
  }
  return models;
}

const unknownShape = () =>
  new ProviderError(
    'invalid-output',
    'The model list came back in a shape fillfree does not know.',
  );

function shaped<T>(schema: z.ZodType<T>, json: unknown): T {
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw unknownShape();
  return parsed.data;
}

const bearer = ({ apiKey }: ListOptions): Record<string, string> =>
  apiKey ? { authorization: `Bearer ${apiKey}` } : {};

async function getJson(
  url: string,
  headers: Record<string, string>,
  options: ListOptions,
): Promise<unknown> {
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, { headers });
  } catch (error) {
    throw toProviderError(error);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw errorFromResponse(response.status, body, response.headers);
  }
  try {
    return await response.json();
  } catch {
    throw unknownShape();
  }
}

/** The free models' requests today on an OpenRouter account, as OpenRouter counts them. */
export interface FreeRequests {
  used: number;
  limit: number;
  remaining: number;
}

const OpenRouterKey = z.object({
  data: z.object({
    free_model_daily_requests: z.object({
      used: z.number().int().nonnegative(),
      limit: z.number().int().nonnegative(),
      remaining: z.number().int().nonnegative(),
    }),
  }),
});

/**
 * What's left of an OpenRouter account's free requests today: its key's own record
 * (`GET /api/v1/key`, `free_model_daily_requests`, whose counter "resets at UTC midnight",
 * OpenRouter's docs, read 2026-12-02). Asking it is no model request, so it costs none of them.
 */
export async function freeRequestsToday(options: ListOptions): Promise<FreeRequests> {
  const { data } = shaped(
    OpenRouterKey,
    await getJson('https://openrouter.ai/api/v1/key', bearer(options), options),
  );
  return data.free_model_daily_requests;
}

/** Kinds `listModels` can list; ChatGPT has its own list, and Chrome's built-in AI has one model. */
export const LISTABLE: ReadonlySet<ProviderKind> = new Set<Listable>([
  'anthropic',
  'openai',
  'gemini',
  'openrouter',
  'ollama',
  'lm-studio',
  'local',
  'compatible',
]);
