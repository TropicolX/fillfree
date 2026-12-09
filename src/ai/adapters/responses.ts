import { z } from 'zod';
import { errorFromResponse, ProviderError, toProviderError } from '../errors';
import type { Message, Source, StreamEvent, Usage } from '../provider';
import { onceEach } from '../sources';
import { parseSse } from '../sse';

/*
 * OpenAI's Responses API as fillfree reads it: the request's instructions and input, and the
 * response, whole or streamed. Shared by the adapters that use it: OpenAI through an API key, and
 * ChatGPT through the person's plan.
 */

export const RESPONSES_URL = 'https://api.openai.com/v1/responses';

const TokenCounts = z.object({ input_tokens: z.number(), output_tokens: z.number() });
export const FailureDetails = z.object({
  code: z.string().nullish(),
  message: z.string().nullish(),
});
export type FailureDetails = z.infer<typeof FailureDetails>;
export const ResponseBody = z.object({
  model: z.string().optional(),
  status: z.string(),
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z
          .array(
            z.object({
              type: z.string(),
              text: z.string().optional(),
              annotations: z
                .array(
                  z.object({
                    type: z.string(),
                    url: z.string().optional(),
                    title: z.string().optional(),
                  }),
                )
                .optional(),
            }),
          )
          .optional(),
        /**
         * A web search call's action (a search, or a page opened or searched in), with its
         * sources when they're asked for: pages by their address, and OpenAI's real-time feeds
         * ("oai-weather") by name alone, which aren't pages.
         */
        action: z
          .object({
            type: z.string().optional(),
            sources: z.array(z.object({ url: z.string().optional() })).optional(),
          })
          .nullish(),
      }),
    )
    .optional(),
  error: FailureDetails.nullish(),
  incomplete_details: z.object({ reason: z.string().nullish() }).nullish(),
  usage: TokenCounts.nullish(),
});
type ResponseBody = z.infer<typeof ResponseBody>;
const ResponseEvent = z.object({
  type: z.string(),
  delta: z.string().optional(),
  response: ResponseBody.optional(),
  code: z.string().nullish(),
  message: z.string().nullish(),
});

export const unknownShape = () =>
  new ProviderError('invalid-output', 'OpenAI answered in a shape fillfree does not know.');

/** The HTTP status each failure code stands for, so it maps like any other error. */
const STATUS_OF: Partial<Record<string, number>> = {
  rate_limit_exceeded: 429,
  invalid_prompt: 400,
  server_error: 500,
};

/** A response that failed, or an error event, as the ProviderError it stands for. */
export function failure({ code, message }: FailureDetails): ProviderError {
  return errorFromResponse(
    STATUS_OF[code ?? ''] ?? 500,
    `${code ?? 'error'}: ${message ?? 'OpenAI stopped with an error.'}`,
    new Headers(),
  );
}

/**
 * Only a completed response is a whole answer. A refusal, a response cut off by a limit or a filter,
 * and a failed one each come back as the ProviderError that says so; `fail` says which a failed
 * response is.
 */
export function finished(
  response: ResponseBody,
  fail: (details: FailureDetails) => ProviderError = failure,
): { text: string; model?: string; usage?: Usage } {
  if (response.status === 'failed') throw fail(response.error ?? {});
  if (response.status === 'incomplete') {
    const reason = response.incomplete_details?.reason;
    if (reason === 'content_filter') {
      throw new ProviderError('refused', "OpenAI's content filter stopped the answer.");
    }
    throw new ProviderError(
      'invalid-output',
      reason === 'max_output_tokens'
        ? 'The answer was cut off at the length limit.'
        : `The answer stopped early (${reason ?? 'no reason given'}).`,
    );
  }
  if (response.status !== 'completed') {
    throw new ProviderError('overloaded', `The answer didn't finish (${response.status}).`);
  }
  const parts = (response.output ?? []).flatMap((item) => item.content ?? []);
  if (parts.some((part) => part.type === 'refusal')) {
    throw new ProviderError('refused', 'The model declined this request.');
  }
  const text = parts.flatMap((part) => (part.type === 'output_text' ? [part.text ?? ''] : []));
  const usage = response.usage
    ? { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens }
    : undefined;
  return { text: text.join(''), model: response.model, usage };
}

/**
 * What a response's web search found: every page each search call consulted and every page the
 * answer cites, each once (titles come only with citations), and how many searches it ran.
 */
export function searchedIn(response: ResponseBody): { sources: Source[]; searches: number } {
  const output = response.output ?? [];
  // Only a search action is charged, and counted: a page opened or searched in isn't.
  const calls = output.filter(
    (item) => item.type === 'web_search_call' && (item.action?.type ?? 'search') === 'search',
  );
  const pages = output.flatMap((item) => [
    ...(item.action?.sources ?? []).flatMap(({ url }) =>
      url === undefined ? [] : [{ url, title: '' }],
    ),
    ...(item.content ?? []).flatMap((part) =>
      (part.annotations ?? []).flatMap(({ type, url, title }) =>
        type === 'url_citation' && url !== undefined ? [{ url, title: title ?? '' }] : [],
      ),
    ),
  ]);
  return { sources: onceEach(pages), searches: calls.length };
}

/** The events that end a response, each carrying the response as it ended. */
const TERMINAL = new Set(['response.completed', 'response.incomplete', 'response.failed']);

/**
 * A streamed response's text as it comes, then `done`, once OpenAI says the response completed.
 * Anything else that ends it, and a stream that closes before OpenAI says how it ended, throws.
 */
export async function* readResponseStream(
  body: ReadableStream<Uint8Array>,
  options: {
    /** The model asked for, in case the response doesn't say. */
    model: string;
    signal?: AbortSignal | undefined;
    fail?: (details: FailureDetails) => ProviderError;
  },
): AsyncGenerator<StreamEvent> {
  const { model, signal, fail = failure } = options;
  let done: { model: string; usage?: Usage } | undefined;
  try {
    for await (const event of parseSse(body)) {
      if (event.data === '[DONE]') continue;
      let json: unknown;
      try {
        json = JSON.parse(event.data);
      } catch {
        throw unknownShape();
      }
      const parsed = ResponseEvent.safeParse(json);
      if (!parsed.success) throw unknownShape();
      const { type, delta, response: ended } = parsed.data;
      if (type === 'response.output_text.delta' && delta) yield { type: 'text', text: delta };
      else if (type === 'error') throw fail(parsed.data);
      else if (ended && TERMINAL.has(type)) {
        const answer = finished(ended, fail);
        done = { model: answer.model ?? model, usage: answer.usage };
        break;
      }
    }
  } catch (error) {
    throw toProviderError(error, signal);
  }
  // A stream that closes before OpenAI says how it ended would pass a cut-off draft as whole.
  if (!done) {
    throw new ProviderError('overloaded', 'The answer stopped before OpenAI finished it.');
  }
  yield { type: 'done', ...done };
}

/** A structured answer's text as the value its schema describes, or `invalid-output`. */
export function valueFrom<T>(
  text: string,
  { name, schema }: { name: string; schema: z.ZodType<T> },
): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError('invalid-output', `The answer for ${name} wasn't JSON.`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ProviderError('invalid-output', `The answer didn't match ${name}.`);
  }
  return parsed.data;
}

/** fillfree's system messages become the instructions; the rest stay in order as the input. */
export function split(messages: readonly Message[]) {
  const instructions = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const input = messages.flatMap((message) =>
    message.role === 'system' ? [] : [{ role: message.role, content: message.content }],
  );
  return { ...(instructions ? { instructions } : {}), input };
}
