import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { errorFromResponse, ProviderError, toProviderError } from '../errors';
import type { Capabilities, Message, Provider, Quoted, Request, Source, Usage } from '../provider';
import { onceEach, quotedOnce } from '../sources';

/** Claude Opus 5.5, unless the user picks another model from their account's list. */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

export interface AnthropicConfig {
  /** The connection's id in settings. */
  id: string;
  /** The user's own Anthropic API key (SPEC 2.3, provider 5). Sent only to Anthropic, never logged. */
  apiKey: string;
  model?: string;
  capabilities?: Capabilities;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

const CLAUDE: Capabilities = {
  strong: true,
  structured: true,
  streaming: true,
  contextTokens: 1_000_000,
};

/**
 * Every Claude model searches the web with the basic tool, at $10 a thousand searches on
 * Anthropic's API, before the tokens their results add. It's the provider's, not the model's, so
 * it holds whatever capabilities the connection was saved with.
 */
const SEARCH = { perSearch: 0.01, quotes: true };

/** How often a search's turn may be paused and sent back before fillfree stops waiting on it. */
const MOST_PAUSES = 3;

/** Answers long enough for any task, without hitting request timeouts. */
const MAX_TOKENS = 16_000;
const MAX_STREAMED_TOKENS = 64_000;

/**
 * Models that take server-side refusal fallbacks in their "default" form: when a safety check declines
 * a request, the API re-runs it on a model chosen for that kind of refusal, in the same call. Others,
 * such as Claude Haiku 5.5, reject the parameter.
 */
const TAKES_FALLBACKS = /^claude-(?:(?:fable|mythos)-5(?:-[12])?|opus-5(?:-5)?|sonnet-5-5)$/;

/**
 * Models from before the effort setting, which refuse it (Anthropic's docs, read 2027-01-01). Every
 * Claude since takes it, so no later one is missed.
 */
const NO_EFFORT = /^claude-(?:3|(?:haiku|sonnet)-4-5|(?:opus|sonnet)-4(?:-[01])?(?:-\d{8})?$)/;

/**
 * How a Claude that thinks unless it's told not to is told, where it can be (Anthropic's docs, read
 * 2027-01-01): at the lowest effort it may still think for most of the time an answer takes. Where
 * a declined request goes on to a model that refuses the setting, that model does as it would.
 */
const WITHOUT_THINKING = [
  [/^claude-(?:haiku-5-5|opus-5|sonnet-5)(?:-\d{8})?$/, { type: 'disabled' }],
  [/^claude-sonnet-5-5(?:-\d{8})?$/, { type: 'between_tools' }],
] as const;

/**
 * What a request with no thinking says besides, in the words Anthropic's docs give for it (read
 * 2027-01-01): at the lowest effort the newest Claudes still think for seconds before the first word.
 */
const STRAIGHT_AWAY: Message = {
  role: 'system',
  content: 'Answer directly without deliberating.',
};

/**
 * Claude through the user's own API key and Anthropic's official SDK (SPEC 2.3, provider 5). fillfree's
 * own backoff retries (withRetry), so the SDK doesn't retry as well.
 */
export function anthropic(config: AnthropicConfig): Provider {
  const model = config.model ?? DEFAULT_ANTHROPIC_MODEL;
  const client = new Anthropic({
    apiKey: config.apiKey,
    // fillfree runs in the user's browser with the user's own key, which never leaves it except to
    // Anthropic.
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    ...(config.fetch ? { fetch: config.fetch } : {}),
  });
  const fallbacks = TAKES_FALLBACKS.test(model)
    ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    : {};
  const takesEffort = !NO_EFFORT.test(model);
  const without = WITHOUT_THINKING.find(([models]) => models.test(model))?.[1];
  const params = (request: Request, mostTokens: number) => {
    // The newest Claudes can't do without thinking, so this asks them for the least of it.
    const isQuick = request.thinking === 'off' && takesEffort;
    return {
      model,
      max_tokens: request.maxOutputTokens ?? mostTokens,
      ...split(
        isQuick && without === undefined ? [...request.messages, STRAIGHT_AWAY] : request.messages,
      ),
      ...fallbacks,
      ...(isQuick ? { output_config: { effort: 'low' as const } } : {}),
      ...(isQuick && without !== undefined ? { thinking: without } : {}),
    };
  };

  return {
    id: config.id,
    ref: { kind: 'anthropic' },
    capabilities: { ...(config.capabilities ?? CLAUDE), webSearch: SEARCH },

    async text(request) {
      try {
        const message = await client.beta.messages.create(params(request, MAX_TOKENS), {
          signal: request.signal,
        });
        throwIfRefused(message);
        throwIfCutOff(message);
        return {
          text: textOf(message.content),
          model: message.model,
          usage: usageOf(message.usage),
        };
      } catch (error) {
        throw fromClaude(error, request.signal);
      }
    },

    async structured(request) {
      // Sent with create, not parse: parse reads the JSON before the stop reason can be checked, so
      // a refusal partway through the JSON would come back as bad output.
      const format = betaZodOutputFormat(request.schema);
      const { signal, onText } = request;
      const { output_config: effort, ...rest } = params(request, MAX_TOKENS);
      // Added up here: the SDK's own text so far is only the block being typed, and an answer another
      // model goes on with has more than one.
      let typed = '';
      try {
        const message =
          onText === undefined
            ? await client.beta.messages.create(
                { ...rest, output_config: { ...effort, format } },
                { signal },
              )
            : await finished(
                client.beta.messages
                  .stream(
                    { ...rest, output_config: { ...effort, format: shapeAlone(format) } },
                    { signal },
                  )
                  .on('text', (more) => {
                    typed += more;
                    onText(typed);
                  }),
              );
        throwIfRefused(message);
        throwIfCutOff(message);
        const value = readAnswer(format, message, request.name);
        return { value, model: message.model, usage: usageOf(message.usage) };
      } catch (error) {
        throw fromClaude(error, request.signal);
      }
    },

    /**
     * The basic search tool, on every model: its results come back as blocks that carry each
     * page's address, which is what fillfree checks, and the answer's citations quote the pages'
     * own words (`cited_text`). With dynamic filtering
     * (`web_search_20260209`) results go through code Claude writes, and may reach the answer only
     * as citations. A paused turn is sent back as it is, and the search carries on (Anthropic's
     * docs) with the searches left; one still paused after `MOST_PAUSES`, or with none left, gives
     * what it has found so far.
     */
    async search(request) {
      const tool = {
        type: 'web_search_20250305' as const,
        name: 'web_search' as const,
        max_uses: request.maxSearches,
      };
      const asked = params(request, MAX_TOKENS);
      try {
        const blocks: (typeof message)['content'] = [];
        const used: Usage = { inputTokens: 0, outputTokens: 0 };
        let message = await client.beta.messages.create(
          { ...asked, tools: [tool] },
          { signal: request.signal },
        );
        let searches = 0;
        for (let pauses = 0; ; pauses += 1) {
          throwIfRefused(message);
          throwIfCutOff(message);
          blocks.push(...message.content);
          searches += message.usage.server_tool_use?.web_search_requests ?? 0;
          used.inputTokens += usageOf(message.usage).inputTokens;
          used.outputTokens += usageOf(message.usage).outputTokens;
          // A continuation may run only the searches left, so the cap and its cost hold whether
          // or not Anthropic counts the ones already run against it.
          const left = request.maxSearches - searches;
          if (message.stop_reason !== 'pause_turn' || pauses >= MOST_PAUSES || left <= 0) break;
          message = await client.beta.messages.create(
            {
              ...asked,
              messages: [...asked.messages, { role: 'assistant', content: blocks }],
              tools: [{ ...tool, max_uses: left }],
            },
            { signal: request.signal },
          );
        }
        const sources = sourcesOf(blocks);
        if (sources.length === 0) throwIfSearchFailed(blocks);
        return {
          text: textOf(blocks),
          sources,
          quoted: quotedOf(blocks),
          searches,
          model: message.model,
          usage: used,
        };
      } catch (error) {
        throw fromClaude(error, request.signal);
      }
    },

    async *stream(request) {
      try {
        const stream = client.beta.messages.stream(params(request, MAX_STREAMED_TOKENS), {
          signal: request.signal,
        });
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            yield { type: 'text', text: event.delta.text };
          }
        }
        const message = await finished(stream);
        throwIfRefused(message);
        throwIfCutOff(message);
        yield { type: 'done', model: message.model, usage: usageOf(message.usage) };
      } catch (error) {
        throw fromClaude(error, request.signal);
      }
    },
  };
}

/**
 * A stream's whole message. The SDK keeps it only once `message_stop` arrives: a body cut before it
 * (a dropped connection) leaves none, and a cut-off draft must not pass as whole.
 */
const finished = <T>(stream: { finalMessage: () => Promise<T> }): Promise<T> =>
  stream.finalMessage().catch((error: unknown) => {
    if (error instanceof AnthropicError && !(error instanceof APIError)) {
      throw new ProviderError('overloaded', 'The answer stopped before Claude finished it.');
    }
    throw error;
  });

/** The shape to answer in, with nothing for the SDK to read the JSON by as a stream ends. */
const shapeAlone = ({ type, schema }: ReturnType<typeof betaZodOutputFormat>) => ({ type, schema });

/** fillfree's system messages become the request's system prompt; the rest stay in order. */
function split(messages: readonly Message[]) {
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const turns = messages.flatMap((message) =>
    message.role === 'system' ? [] : [{ role: message.role, content: message.content }],
  );
  return { ...(system ? { system } : {}), messages: turns };
}

function textOf(content: readonly { type: string }[]): string {
  return content
    .flatMap((block) => (block.type === 'text' && 'text' in block ? [String(block.text)] : []))
    .join('');
}

function usageOf(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}): Usage {
  return {
    // Cached input still counts as input the user's key paid for.
    inputTokens:
      usage.input_tokens +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0),
    outputTokens: usage.output_tokens,
  };
}

/** A block of an answer, as far as a search's results and citations are read from it. */
interface Block {
  type: string;
  content?: unknown;
  citations?: unknown;
}

/** An address and a title, as a search result and a citation of one both carry them. */
const isPage = (value: unknown): value is Source =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Partial<Source>).url === 'string' &&
  typeof (value as Partial<Source>).title === 'string';

/** Every page a search found or the answer cites, each once, in the order found. */
function sourcesOf(blocks: readonly Block[]): Source[] {
  const pages = blocks.flatMap((block) => {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      return block.content.filter(isPage);
    }
    return block.type === 'text' && Array.isArray(block.citations)
      ? block.citations.filter(isPage)
      : [];
  });
  return onceEach(pages);
}

/**
 * The pages the answer cites, with the words each citation quotes from its page. A citation's title
 * may be null (the SDK's `string | null`), and its words count all the same.
 */
function quotedOf(blocks: readonly Block[]): Quoted[] {
  const cites = blocks.flatMap((block) =>
    block.type === 'text' && Array.isArray(block.citations)
      ? block.citations.flatMap((cite: unknown) => {
          if (typeof cite !== 'object' || cite === null) return [];
          const { type, url, title, cited_text: words } = cite as Partial<Record<string, unknown>>;
          return type === 'web_search_result_location' &&
            typeof url === 'string' &&
            typeof words === 'string'
            ? [{ url, title: typeof title === 'string' ? title : '', words }]
            : [];
        })
      : [],
  );
  return quotedOnce(cites);
}

/** What each of a search's own error codes means, in Anthropic's web search docs. */
const SEARCH_ERRORS: Partial<Record<string, 'rate-limit' | 'overloaded' | 'bad-request'>> = {
  too_many_requests: 'rate-limit',
  unavailable: 'overloaded',
  invalid_tool_input: 'bad-request',
  query_too_long: 'bad-request',
  request_too_large: 'bad-request',
};

/**
 * A search that found nothing because it failed says so in its result, in an answer that
 * otherwise came back whole; one that ran and found nothing has an empty list, which isn't a
 * failure.
 */
function throwIfSearchFailed(blocks: readonly Block[]) {
  for (const block of blocks) {
    const content = block.content as { type?: unknown; error_code?: unknown } | undefined;
    if (
      block.type !== 'web_search_tool_result' ||
      content?.type !== 'web_search_tool_result_error'
    ) {
      continue;
    }
    const code = String(content.error_code);
    const kind = SEARCH_ERRORS[code];
    if (kind !== undefined) {
      throw new ProviderError(kind, `Claude’s web search failed (${code}).`, { code });
    }
  }
}

/** The answer read into the task's schema; one that doesn't fit fails as invalid output. */
function readAnswer<T>(
  format: { parse: (content: string) => T },
  message: { content: readonly { type: string }[] },
  name: string,
): T {
  try {
    return format.parse(textOf(message.content));
  } catch {
    throw new ProviderError('invalid-output', `The answer didn’t match ${name}.`);
  }
}

/** A refusal comes back as a normal answer; after any fallback ran, it means the request was declined. */
function throwIfRefused(message: {
  stop_reason: string | null;
  stop_details?: { category?: string | null } | null;
}) {
  if (message.stop_reason !== 'refusal') return;
  const category = message.stop_details?.category;
  throw new ProviderError(
    'refused',
    `Claude declined this request${category ? ` (${category})` : ''}.`,
  );
}

/** An answer stopped by the length limit isn't whole, and no fillfree task can use half of one. */
function throwIfCutOff(message: { stop_reason: string | null }) {
  if (message.stop_reason === 'max_tokens') {
    throw new ProviderError('invalid-output', 'The answer was cut off at the length limit.');
  }
}

/** The SDK's typed errors, as the ProviderErrors the rest of fillfree explains. */
export function fromClaude(error: unknown, signal?: AbortSignal): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof APIUserAbortError || signal?.aborted) {
    return new ProviderError('cancelled', 'Stopped by the user');
  }
  if (error instanceof APIConnectionTimeoutError) {
    return new ProviderError('timeout', 'The request took too long');
  }
  if (error instanceof APIConnectionError) return new ProviderError('network', error.message);
  if (isApiError(error)) {
    const code = error.errorCode ?? undefined;
    // The monthly spend cap is a 429 that waiting won't clear.
    if (error.type === 'billing_error' || code === 'enforced_spend_limit_reached') {
      return new ProviderError('quota', error.message, { status: error.status, code });
    }
    // An error in the middle of a stream has no HTTP status; its type says which one it stands for.
    const status = error.status ?? STATUS_OF[error.type ?? ''] ?? 500;
    return errorFromResponse(
      status,
      JSON.stringify(error.error ?? {}),
      error.headers ?? new Headers(),
    );
  }
  return toProviderError(error, signal);
}

/** The HTTP status each of Anthropic's error types comes with, from its errors reference. */
const STATUS_OF: Partial<Record<string, number>> = {
  invalid_request_error: 400,
  authentication_error: 401,
  billing_error: 402,
  permission_error: 403,
  not_found_error: 404,
  request_too_large: 413,
  rate_limit_error: 429,
  api_error: 500,
  timeout_error: 504,
  overloaded_error: 529,
};

/** `instanceof` alone would type the error's fields as any; this keeps their real types. */
function isApiError(error: unknown): error is APIError {
  return error instanceof APIError;
}
