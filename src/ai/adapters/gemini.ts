import { z } from 'zod';
import {
  errorFromResponse,
  nextMidnight,
  ProviderError,
  retryAfterMs,
  toProviderError,
} from '../errors';
import type { Capabilities, Message, Provider, Request, StreamEvent, Usage } from '../provider';
import { parseSse } from '../sse';
import { asTyped } from './as-typed';
import { schemaFor } from './json-schema';

export interface GeminiConfig {
  /** The connection's id in settings. */
  id: string;
  /**
   * A Gemini API key from Google AI Studio, free or paid (SPEC 2.3, provider 2). Sent only to Google,
   * in a header, so it never sits in a URL; never logged.
   */
  apiKey: string;
  /** A model from the user's account that supports `generateContent`. */
  model: string;
  capabilities: Capabilities;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

const Answer = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
    })
    .optional(),
  modelVersion: z.string().optional(),
});
type Answer = z.infer<typeof Answer>;

const unknownShape = () =>
  new ProviderError('invalid-output', 'Gemini answered in a shape fillfree does not know.');

/** Finish reasons that mean Google's safety systems stopped the answer. */
const DECLINED = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'LANGUAGE',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
]);

/**
 * Reads one answer, or one chunk of a streamed one: its text (thinking left out), and whether and
 * how it finished. A blocked prompt, a declined answer and a cut-off answer each fail as the
 * ProviderError that says so.
 */
function read(answer: Answer): { text: string; finished: boolean; usage?: Usage } {
  const blocked = answer.promptFeedback?.blockReason;
  if (blocked) throw new ProviderError('refused', `Gemini declined the request (${blocked}).`);
  const candidate = answer.candidates?.[0];
  const reason = candidate?.finishReason;
  if (reason && DECLINED.has(reason)) {
    throw new ProviderError('refused', `Gemini declined the request (${reason}).`);
  }
  if (reason === 'MAX_TOKENS') {
    throw new ProviderError('invalid-output', 'The answer was cut off at the length limit.');
  }
  if (reason && reason !== 'STOP') {
    throw new ProviderError('invalid-output', `The answer stopped early (${reason}).`);
  }
  const text = (candidate?.content?.parts ?? [])
    .flatMap((part) => (part.thought ? [] : [part.text ?? '']))
    .join('');
  const counts = answer.usageMetadata;
  const usage = counts && {
    inputTokens: counts.promptTokenCount ?? 0,
    // Thinking is paid for as output.
    outputTokens: (counts.candidatesTokenCount ?? 0) + (counts.thoughtsTokenCount ?? 0),
  };
  return { text, finished: reason === 'STOP', usage };
}

/** A refusal's quota failures: each quota it broke, by its ID, with its value. */
const QuotaRefusal = z.object({
  error: z.object({
    details: z.array(
      z.looseObject({
        violations: z
          .array(
            z.looseObject({ quotaId: z.string().optional(), quotaValue: z.string().optional() }),
          )
          .optional(),
      }),
    ),
  }),
});

/**
 * The day's request limit a refusal names, where it does: the quota value of its per-day requests
 * quota. A refusal lists every quota it broke, tokens a day among them for some models, and a
 * token count isn't a number of requests. Google's free limits are shown only in
 * AI Studio, and these IDs aren't on any page found, so it's read where present and nothing
 * depends on it alone.
 */
function dayLimit(body: string): number | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  const refusal = QuotaRefusal.safeParse(parsed);
  if (!refusal.success) return undefined;
  const daily = refusal.data.error.details
    .flatMap(({ violations }) => violations ?? [])
    .find(({ quotaId }) => quotaId !== undefined && /Requests\w*PerDay/i.test(quotaId));
  const limit = Number(daily?.quotaValue);
  return Number.isInteger(limit) && limit > 0 ? limit : undefined;
}

/**
 * Google's errors, by status. Two need the body: a bad key has come back as a 400 naming it, and a
 * 429 says "exceeded your current quota" whether it's the per-minute limit (wait and retry) or the
 * day's (wait for tomorrow). The quota's id says which, and RetryInfo how long to wait.
 */
function geminiError(status: number, body: string, headers: Headers): ProviderError {
  const message = `HTTP ${status}: ${body.slice(0, 300)}`;
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(body)) {
    return new ProviderError('auth', message, { status });
  }
  if (status === 429) {
    // The day's requests come back at midnight Pacific (Google's docs, read 2026-12-02).
    if (/PerDay|quota_exceeded/i.test(body)) {
      const limit = dayLimit(body);
      return new ProviderError('quota', message, {
        status,
        resetsAt: nextMidnight('America/Los_Angeles', Date.now()),
        ...(limit === undefined ? {} : { limit }),
      });
    }
    const delay = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(body)?.[1];
    return new ProviderError('rate-limit', message, {
      status,
      retryAfterMs: delay === undefined ? retryAfterMs(headers) : Number(delay) * 1_000,
    });
  }
  return errorFromResponse(status, body, headers);
}

/**
 * Gemini through an API key from Google AI Studio, on `generateContent` (SPEC 2.3, provider 2).
 * fillfree's system messages become the system instruction; the rest become turns ("model" is
 * Gemini's word for the assistant).
 */
export function gemini(config: GeminiConfig): Provider {
  const send = config.fetch ?? fetch;

  async function post(method: string, body: object, signal?: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await send(`${API}/${encodeURIComponent(config.model)}:${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      throw toProviderError(error, signal);
    }
    if (!response.ok) {
      throw geminiError(response.status, await response.text().catch(() => ''), response.headers);
    }
    return response;
  }

  async function generate(body: object, signal?: AbortSignal) {
    const response = await post('generateContent', body, signal);
    let json: unknown;
    try {
      json = await response.json();
    } catch (error) {
      if (signal?.aborted) throw toProviderError(error, signal);
      throw unknownShape();
    }
    const parsed = Answer.safeParse(json);
    if (!parsed.success) throw unknownShape();
    const { text, finished, usage } = read(parsed.data);
    if (!finished) throw new ProviderError('overloaded', 'Gemini’s answer didn’t finish.');
    return { text, model: parsed.data.modelVersion ?? config.model, usage };
  }

  const body = (request: Request, generation: object = {}) => ({
    ...split(request.messages),
    generationConfig: {
      ...(request.maxOutputTokens === undefined
        ? {}
        : { maxOutputTokens: request.maxOutputTokens }),
      ...generation,
    },
  });

  async function* events(asked: object, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
    const response = await post('streamGenerateContent?alt=sse', asked, signal);
    if (!response.body) throw unknownShape();
    let model = config.model;
    let usage: Usage | undefined;
    let finished = false;
    try {
      for await (const event of parseSse(response.body)) {
        let json: unknown;
        try {
          json = JSON.parse(event.data);
        } catch {
          throw unknownShape();
        }
        const parsed = Answer.safeParse(json);
        if (!parsed.success) throw unknownShape();
        const chunk = read(parsed.data);
        model = parsed.data.modelVersion ?? model;
        usage = chunk.usage ?? usage;
        if (chunk.text) yield { type: 'text', text: chunk.text };
        finished ||= chunk.finished;
      }
    } catch (error) {
      throw toProviderError(error, signal);
    }
    // Gemini's stream just closes; only a chunk that finished says the answer is whole.
    if (!finished) {
      throw new ProviderError('overloaded', 'The answer stopped before Gemini finished it.');
    }
    yield { type: 'done', model, usage };
  }

  return {
    id: config.id,
    ref: { kind: 'gemini' },
    capabilities: config.capabilities,

    text: (request) => generate(body(request), request.signal),

    async structured(request) {
      const { signal, onText } = request;
      const schema = schemaFor(request.schema);
      const asked = body(request, {
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      });
      const answer =
        onText === undefined
          ? await generate(asked, signal)
          : await asTyped(events(asked, signal), { model: config.model, onText });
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

    stream: (request) => events(body(request), request.signal),
  };
}

/** System messages become the system instruction; the rest become user and model turns. */
function split(messages: readonly Message[]) {
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const contents = messages.flatMap((message) =>
    message.role === 'system'
      ? []
      : [
          {
            role: message.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: message.content }],
          },
        ],
  );
  return { ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents };
}
