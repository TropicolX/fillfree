import { z } from 'zod';
import {
  errorFromResponse,
  ProviderError,
  retryAfterMs,
  toProviderError,
  type ProviderErrorKind,
} from '../errors';
import type { Capabilities, Provider, Request, StreamEvent, Usage } from '../provider';
import {
  failure,
  FailureDetails,
  readResponseStream,
  RESPONSES_URL,
  split,
  unknownShape,
  valueFrom,
} from './responses';
import { schemaFor } from './json-schema';

export interface ChatGptConfig {
  /** The connection's id in settings. */
  id: string;
  /**
   * An access token from the person's ChatGPT sign-in, refreshed when it's close to expiring. Given
   * a token OpenAI just refused, it gets a fresh one.
   */
  token: (rejected?: string) => Promise<string>;
  /** A model's `slug`, from `chatGptModels`. */
  model: string;
  capabilities: Capabilities;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

const MODELS_URL = 'https://api.openai.com/v1/models';

/**
 * OpenAI's plan-usage codes, from its recovery table, as the kinds fillfree explains. A usage limit
 * is `quota`: never retried, and its message leads to "Manage usage". Not being eligible is `auth`
 * with its own message, so it never sends the person back through a sign-in that can't help.
 */
const PLAN_ERRORS: Readonly<Record<string, ProviderErrorKind>> = {
  subscription_sharing_usage_limit_exceeded: 'quota',
  subscription_sharing_usage_unavailable: 'overloaded',
  subscription_sharing_user_unavailable: 'overloaded',
  subscription_sharing_user_not_eligible: 'auth',
  subscription_sharing_invalid_user: 'auth',
  chatpass_v2_scope_not_authorized: 'auth',
  chatpass_v2_invalid_authorization_context: 'auth',
  subscription_sharing_unsupported_capability: 'bad-request',
  subscription_sharing_route_not_supported: 'bad-request',
};

/** A failed response, mid-stream or before it, with the plan-usage codes read first. */
function planFailure(details: FailureDetails, status?: number, headers?: Headers): ProviderError {
  const kind = details.code ? PLAN_ERRORS[details.code] : undefined;
  if (kind === undefined || !details.code) return failure(details);
  return new ProviderError(kind, `${details.code}: ${details.message ?? 'no message'}`, {
    code: details.code,
    ...(status === undefined ? {} : { status }),
    ...(headers === undefined ? {} : { retryAfterMs: retryAfterMs(headers) }),
  });
}

const ErrorBody = z.object({ error: FailureDetails });

/** An HTTP error before any answer: by its plan-usage code when it has one, else by its status. */
async function httpError(response: Response): Promise<ProviderError> {
  const body = await response.text().catch(() => '');
  let parsed;
  try {
    parsed = ErrorBody.safeParse(JSON.parse(body));
  } catch {
    parsed = undefined;
  }
  const code = parsed?.success ? parsed.data.error.code : undefined;
  if (parsed?.success && code && code in PLAN_ERRORS) {
    return planFailure(parsed.data.error, response.status, response.headers);
  }
  return errorFromResponse(response.status, body, response.headers);
}

/** Where a request's access token comes from: the sign-in, which renews one OpenAI refused. */
type TokenSource = ChatGptConfig['token'];

/**
 * Sends `request` with the plan's access token. A token OpenAI refuses (401) gets one fresh try, so a
 * session ends only when its refresh does, as OpenAI asks.
 */
async function withToken(
  token: TokenSource,
  request: (token: string) => Promise<Response>,
): Promise<Response> {
  const first = await token();
  const response = await request(first);
  if (response.status !== 401) return response;
  const renewed = await token(first);
  return renewed === first ? response : request(renewed);
}

/**
 * The person's ChatGPT plan, through Sign in with ChatGPT, on the Responses API (SPEC 2.3,
 * provider 1). OpenAI's guide for this route: every request streams and stores nothing, the system
 * messages become the instructions, and `max_output_tokens` and `temperature` aren't taken, so the
 * request's length cap is left out.
 */
export function chatGpt(config: ChatGptConfig): Provider {
  const send = config.fetch ?? fetch;

  async function post(body: object, signal?: AbortSignal): Promise<Response> {
    const attempt = async (token: string) => {
      try {
        return await send(RESPONSES_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
          signal,
        });
      } catch (error) {
        throw toProviderError(error, signal);
      }
    };
    const response = await withToken(config.token, attempt);
    if (!response.ok) throw await httpError(response);
    return response;
  }

  const body = (request: Request) => ({
    model: config.model,
    ...split(request.messages),
    store: false,
    stream: true,
  });

  async function* events(request: Request, extra: object = {}): AsyncGenerator<StreamEvent> {
    const response = await post({ ...body(request), ...extra }, request.signal);
    if (!response.body) throw unknownShape();
    yield* readResponseStream(response.body, {
      model: config.model,
      signal: request.signal,
      fail: (details) => planFailure(details),
    });
  }

  /** The whole answer, read from the stream every request on this route is. */
  async function whole(request: Request, extra: object = {}) {
    let text = '';
    let model = config.model;
    let usage: Usage | undefined;
    for await (const event of events(request, extra)) {
      if (event.type === 'text') text += event.text;
      else ({ model, usage } = event);
    }
    return { text, model, ...(usage === undefined ? {} : { usage }) };
  }

  return {
    id: config.id,
    ref: { kind: 'chatgpt' },
    capabilities: config.capabilities,

    text: (request) => whole(request),

    async structured(request) {
      const schema = schemaFor(request.schema);
      const answer = await whole(request, {
        text: { format: { type: 'json_schema', name: request.name, schema, strict: true } },
      });
      return { value: valueFrom(answer.text, request), model: answer.model, usage: answer.usage };
    },

    stream: (request) => events(request),
  };
}

const Models = z.object({
  models: z.array(
    z.object({ slug: z.string(), display_name: z.string(), visibility: z.string().optional() }),
  ),
});

/**
 * The models the signed-in account can use, in the order OpenAI lists them, as OpenAI's guide
 * says: only those meant for display. `name` is for the person, `slug` for requests.
 */
export async function chatGptModels(
  token: TokenSource,
  send: typeof fetch = fetch,
): Promise<{ slug: string; name: string }[]> {
  const response = await withToken(token, async (current) => {
    try {
      return await send(MODELS_URL, { headers: { authorization: `Bearer ${current}` } });
    } catch (error) {
      throw toProviderError(error);
    }
  });
  if (!response.ok) throw await httpError(response);
  const parsed = Models.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unknownShape();
  return parsed.data.models
    .filter((model) => model.visibility === 'list')
    .map((model) => ({ slug: model.slug, name: model.display_name }));
}
