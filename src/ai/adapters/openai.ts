import { errorFromResponse, toProviderError } from '../errors';
import type { Capabilities, Provider, Request, StreamEvent } from '../provider';
import { asTyped } from './as-typed';
import {
  finished,
  readResponseStream,
  ResponseBody,
  RESPONSES_URL,
  searchedIn,
  split,
  unknownShape,
  valueFrom,
} from './responses';
import { schemaFor } from './json-schema';

export interface OpenAiConfig {
  /** The connection's id in settings. */
  id: string;
  /** The user's own OpenAI API key (SPEC 2.3, provider 5). Sent only to OpenAI, never logged. */
  apiKey: string;
  /** A model from the user's account, as `GET /v1/models` lists them. */
  model: string;
  capabilities: Capabilities;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

/**
 * OpenAI through the user's own API key, on the Responses API (SPEC 2.3, provider 5). fillfree's
 * system messages become the instructions, and nothing is stored on OpenAI's side.
 */
export function openAi(config: OpenAiConfig): Provider {
  const send = config.fetch ?? fetch;

  async function post(body: object, signal?: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await send(RESPONSES_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      throw toProviderError(error, signal);
    }
    if (!response.ok) {
      throw errorFromResponse(
        response.status,
        await response.text().catch(() => ''),
        response.headers,
      );
    }
    return response;
  }

  async function respond(body: object, signal?: AbortSignal) {
    const response = await post(body, signal);
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      if (signal?.aborted) throw toProviderError(error, signal);
      throw unknownShape();
    }
    const parsed = ResponseBody.safeParse(json);
    if (!parsed.success) throw unknownShape();
    const answer = finished(parsed.data);
    return { ...answer, model: answer.model ?? config.model, response: parsed.data };
  }

  const body = (request: Request) => ({
    model: config.model,
    ...split(request.messages),
    store: false,
    ...(request.maxOutputTokens === undefined
      ? {}
      : { max_output_tokens: request.maxOutputTokens }),
  });

  async function* events(asked: object, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    const response = await post({ ...asked, stream: true }, signal);
    if (!response.body) throw unknownShape();
    yield* readResponseStream(response.body, { model: config.model, signal });
  }

  return {
    id: config.id,
    ref: { kind: 'openai' },
    // OpenAI's web search: $10 a thousand calls, before the search content tokens. It's the
    // provider's, not the model's, so it holds whatever the connection was saved with. Its
    // citations give a page's address and title, never its words.
    capabilities: { ...config.capabilities, webSearch: { perSearch: 0.01, quotes: false } },

    async text(request) {
      const { text, model, usage } = await respond(body(request), request.signal);
      return { text, model, usage };
    },

    /**
     * The Responses API's own web search, with every source it consulted asked for, and no more
     * search calls than `maxSearches` (`max_tool_calls` caps them all).
     */
    async search(request) {
      const answer = await respond(
        {
          ...body(request),
          tools: [{ type: 'web_search' }],
          include: ['web_search_call.action.sources'],
          max_tool_calls: request.maxSearches,
        },
        request.signal,
      );
      return {
        text: answer.text,
        ...searchedIn(answer.response),
        quoted: [],
        model: answer.model,
        usage: answer.usage,
      };
    },

    async structured(request) {
      const { name, signal, onText } = request;
      const schema = schemaFor(request.schema);
      const asked = {
        ...body(request),
        text: { format: { type: 'json_schema', name, schema, strict: true } },
      };
      const answer =
        onText === undefined
          ? await respond(asked, signal)
          : await asTyped(events(asked, signal), { model: config.model, onText });
      return { value: valueFrom(answer.text, request), model: answer.model, usage: answer.usage };
    },

    stream: (request) => events(body(request), request.signal),
  };
}
