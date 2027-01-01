import { z } from 'zod';
import { errorFromResponse, nextMidnight, ProviderError, toProviderError } from '../errors';
import type { Capabilities, Provider, Request, StreamEvent, TextAnswer, Usage } from '../provider';
import type { ProviderRef } from '../providers';
import { onceEach, quotedOnce } from '../sources';
import { parseSse } from '../sse';
import { asTyped } from './as-typed';
import { schemaFor } from './json-schema';

export interface CompatibleConfig {
  /** The connection's id in settings. */
  id: string;
  ref: ProviderRef;
  /**
   * Up to and including the version, as each server documents it: Ollama `http://localhost:11434/v1`,
   * LM Studio `http://localhost:1234/v1`, OpenRouter `https://openrouter.ai/api/v1`.
   */
  baseUrl: string;
  /** Local servers usually need none. Sent only to `baseUrl`, never logged (SPEC 2.5). */
  apiKey?: string;
  model: string;
  capabilities: Capabilities;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

const TokenCounts = z.object({ prompt_tokens: z.number(), completion_tokens: z.number() });
/** A failure sent inside an HTTP 200 answer, as OpenRouter does when a stream breaks partway. */
const ServerError = z.object({
  code: z.union([z.number(), z.string()]).nullish(),
  message: z.string().nullish(),
});
const Completion = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable(),
          /** The pages an answer cites, as OpenRouter's web search gives them. */
          annotations: z
            .array(
              z.object({
                type: z.string(),
                url_citation: z
                  .object({
                    url: z.string(),
                    title: z.string().nullish(),
                    /** What the page said, as OpenRouter adds it where it has it. */
                    content: z.string().nullish(),
                  })
                  .nullish(),
              }),
            )
            .nullish(),
        }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: TokenCounts.nullish(),
});
const Chunk = z.object({
  model: z.string().optional(),
  error: ServerError.nullish(),
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullish() }).nullish(),
        finish_reason: z.string().nullish(),
      }),
    )
    .nullish(),
  usage: TokenCounts.nullish(),
});

const usageOf = (counts?: z.infer<typeof TokenCounts> | null): Usage | undefined =>
  counts
    ? { inputTokens: counts.prompt_tokens, outputTokens: counts.completion_tokens }
    : undefined;

const unknownShape = () =>
  new ProviderError('invalid-output', 'The provider answered in a shape fillfree does not know.');

/** Past this, a limit's reset is the day's, not the minute's. */
const BEYOND_THE_MINUTE = 2 * 60_000;

/**
 * OpenRouter's own 429 for its free models, which says which limit it hit only by when that limit
 * resets: `X-RateLimit-Reset`, in milliseconds since the epoch, describes "the limit that was hit"
 * (OpenRouter's docs, read 2026-12-02). Its body is the same "Rate limit exceeded" for both. A
 * reset more than two minutes off is the day's allowance (20 requests a minute, and 50 or 1,000 a
 * UTC day), used up till then and never retried, as a failed request counts against it too
 * (SPEC 4.9). A sooner one is the minute's, waited out. A 429 without the header, from the model's
 * own provider behind OpenRouter, goes through the usual mapping, unless its words name the day.
 */
export function openRouterLimit(
  status: number,
  body: string,
  headers: Headers,
  now: number,
): ProviderError | undefined {
  if (status !== 429) return undefined;
  const message = `HTTP ${String(status)}: ${body.slice(0, 300)}`;
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (!headers.has('x-ratelimit-reset') || !Number.isFinite(reset)) {
    // No reset given, but its words name the day: back at the next UTC day, as OpenRouter counts.
    return /per[ -]?day/i.test(body)
      ? new ProviderError('quota', message, { status, resetsAt: nextMidnight('UTC', now) })
      : undefined;
  }
  if (reset - now <= BEYOND_THE_MINUTE) {
    return new ProviderError('rate-limit', message, {
      status,
      retryAfterMs: Math.max(0, reset - now),
    });
  }
  // The day's allowance, which the same headers count: 50 requests, or 1,000 with credits bought.
  const limit = Number(headers.get('x-ratelimit-limit'));
  return new ProviderError('quota', message, {
    status,
    resetsAt: reset,
    ...(headers.has('x-ratelimit-limit') && Number.isInteger(limit) && limit > 0 ? { limit } : {}),
  });
}

/** An HTTP code in the error goes through the usual mapping, so a 429 still waits and retries. */
function serverError({ code, message }: z.infer<typeof ServerError>): ProviderError {
  const said = message ?? 'The provider stopped with an error.';
  return typeof code === 'number'
    ? errorFromResponse(code, said, new Headers())
    : new ProviderError('overloaded', said);
}

/**
 * An answer that ended in failure though it came with HTTP 200: an error sent in the answer, or a
 * choice cut off by an error, the length limit or a content filter. Reporting it as finished would
 * pass a cut-off draft off as whole.
 */
function failureIn(
  error: z.infer<typeof ServerError> | null | undefined,
  finishReason: string | null | undefined,
): ProviderError | undefined {
  if (error) return serverError(error);
  if (finishReason === 'error') {
    return new ProviderError('overloaded', 'The provider stopped partway through the answer.');
  }
  if (finishReason === 'length') {
    return new ProviderError('invalid-output', 'The answer was cut off at the length limit.');
  }
  if (finishReason === 'content_filter') {
    return new ProviderError('refused', 'The provider’s content filter stopped the answer.');
  }
  return undefined;
}

/**
 * OpenRouter's web search on Exa's engine: about $0.007 a search, from the account's credits, "even
 * with free models" (OpenRouter's docs, read 2026-12-01). Its citations carry the excerpts Exa
 * drew from each page, in the page's own words (`content`, read 2026-12-04).
 */
const OPENROUTER_SEARCH = { perSearch: 0.007, quotes: true };

/**
 * What OpenRouter is asked for where a request wants no thinking, the least first (its docs on
 * reasoning tokens, read 2027-01-01). A model that can't do without says so with a 400 ("Reasoning
 * is mandatory for this endpoint and cannot be disabled."), and is asked for the next one down.
 */
const LESS_THINKING = [
  { reasoning: { enabled: false } },
  { reasoning: { effort: 'low' } },
  {},
] as const;

/** How far down that list each model has been, so only the first request to one is turned down. */
const takes = new Map<string, number>();

/** What asks for an answer as it's typed, with what it used at its end. */
const STREAMED = { stream: true, stream_options: { include_usage: true } };

const refusesToThinkLess = (error: unknown) =>
  error instanceof ProviderError &&
  error.details.status === 400 &&
  /reasoning/i.test(error.message);

/**
 * Any server with OpenAI's Chat Completions API: Ollama, LM Studio, OpenRouter and custom endpoints
 * (SPEC 2.3, providers 4 and 5). Structured output asks for a strict JSON schema, so every field in
 * a schema must be listed: use `.nullable()` rather than `.optional()`.
 */
export function openAiCompatible(config: CompatibleConfig): Provider {
  const send = config.fetch ?? fetch;
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  async function post(body: object, signal?: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await send(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      throw toProviderError(error, signal);
    }
    if (!response.ok) {
      const said = await response.text().catch(() => '');
      throw (
        (config.ref.kind === 'openrouter'
          ? openRouterLimit(response.status, said, response.headers, Date.now())
          : undefined) ?? errorFromResponse(response.status, said, response.headers)
      );
    }
    return response;
  }

  /** Sends a request, with its thinking turned off or down where it asks for that. */
  async function postFor(request: Request, extra: object = {}): Promise<Response> {
    const body = {
      model: config.model,
      messages: request.messages,
      ...(request.maxOutputTokens === undefined ? {} : { max_tokens: request.maxOutputTokens }),
      ...extra,
    };
    if (request.thinking === undefined || config.ref.kind !== 'openrouter') {
      return post(body, request.signal);
    }
    for (;;) {
      const at = takes.get(config.model) ?? 0;
      try {
        return await post({ ...body, ...LESS_THINKING[at] }, request.signal);
      } catch (error) {
        if (at >= LESS_THINKING.length - 1 || !refusesToThinkLess(error)) throw error;
        takes.set(config.model, at + 1);
      }
    }
  }

  /** A response that came whole. */
  async function whole(response: Response, signal?: AbortSignal) {
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      if (signal?.aborted) throw toProviderError(error, signal);
      throw unknownShape();
    }
    const failed = z.object({ error: ServerError }).safeParse(json);
    if (failed.success) throw serverError(failed.data.error);
    const parsed = Completion.safeParse(json);
    if (!parsed.success) throw unknownShape();
    const { choices, model, usage } = parsed.data;
    const failure = failureIn(undefined, choices[0]?.finish_reason);
    if (failure) throw failure;
    return {
      text: choices[0]?.message.content ?? '',
      cites: choices[0]?.message.annotations ?? [],
      model: model ?? config.model,
      usage: usageOf(usage),
    };
  }

  /** A streamed response's text as it comes, then its model and usage. */
  async function* typed(response: Response, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    if (!response.body) throw unknownShape();
    let model = config.model;
    let usage: Usage | undefined;
    // Only `[DONE]` or a finished choice says the answer is whole. A body that just closes (a
    // proxy dropping the line, a local server crashing) would pass a cut-off draft as whole.
    let finished = false;
    try {
      for await (const event of parseSse(response.body)) {
        if (event.data === '[DONE]') {
          finished = true;
          break;
        }
        let json: unknown;
        try {
          json = JSON.parse(event.data);
        } catch {
          throw unknownShape();
        }
        const chunk = Chunk.safeParse(json);
        if (!chunk.success) throw unknownShape();
        const finishReason = chunk.data.choices?.[0]?.finish_reason;
        const failure = failureIn(chunk.data.error, finishReason);
        if (failure) throw failure;
        if (finishReason) finished = true;
        model = chunk.data.model ?? model;
        usage = usageOf(chunk.data.usage) ?? usage;
        const text = chunk.data.choices?.[0]?.delta?.content;
        if (text) yield { type: 'text', text };
      }
    } catch (error) {
      throw toProviderError(error, signal);
    }
    if (!finished) {
      throw new ProviderError('overloaded', 'The answer stopped before the provider finished it.');
    }
    yield { type: 'done', model, usage };
  }

  const complete = async (request: Request, extra?: object) =>
    whole(await postFor(request, extra), request.signal);

  /** An answer in a shape, told as it's typed: some servers stream words and send a shape whole. */
  async function completeAsTyped(
    request: Request,
    extra: object,
    onText: (soFar: string) => void,
  ): Promise<TextAnswer> {
    const response = await postFor(request, { ...extra, ...STREAMED });
    return response.headers.get('content-type')?.includes('application/json')
      ? whole(response, request.signal)
      : asTyped(typed(response, request.signal), { model: config.model, onText });
  }

  const searches = config.ref.kind === 'openrouter';

  return {
    id: config.id,
    ref: config.ref,
    capabilities: searches
      ? { ...config.capabilities, webSearch: OPENROUTER_SEARCH }
      : config.capabilities,
    ...(searches
      ? {
          /**
           * OpenRouter's web plugin on Exa's engine, whose price is known: one search a request,
           * charged to the account's credits, free models too (OpenRouter's docs).
           */
          async search(request: Request) {
            const answer = await complete(request, {
              plugins: [{ id: 'web', engine: 'exa', max_results: 5 }],
            });
            const pages = answer.cites.flatMap(({ type, url_citation: cited }) =>
              type === 'url_citation' && cited
                ? [{ url: cited.url, title: cited.title ?? '', words: cited.content ?? '' }]
                : [],
            );
            return {
              text: answer.text,
              sources: onceEach(pages.map(({ url, title }) => ({ url, title }))),
              quoted: quotedOnce(pages),
              searches: 1,
              model: answer.model,
              usage: answer.usage,
            };
          },
        }
      : {}),

    async text(request) {
      const { text, model, usage } = await complete(request);
      return { text, model, usage };
    },

    async structured(request) {
      const schema = schemaFor(request.schema);
      const format = {
        response_format: {
          type: 'json_schema',
          json_schema: { name: request.name, schema, strict: true },
        },
      };
      const answer =
        request.onText === undefined
          ? await complete(request, format)
          : await completeAsTyped(request, format, request.onText);
      let json: unknown;
      try {
        json = JSON.parse(answer.text);
      } catch {
        throw new ProviderError('invalid-output', `The answer for ${request.name} wasn’t JSON.`);
      }
      const parsed = request.schema.safeParse(json);
      if (!parsed.success) {
        throw new ProviderError('invalid-output', `The answer didn’t match ${request.name}.`);
      }
      return { value: parsed.data, model: answer.model, usage: answer.usage };
    },

    async *stream(request): AsyncGenerator<StreamEvent> {
      yield* typed(await postFor(request, STREAMED), request.signal);
    },
  };
}
