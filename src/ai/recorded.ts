import { z } from 'zod';
import { ProviderError } from './errors';
import type {
  Capabilities,
  Provider,
  Request,
  StreamEvent,
  StructuredRequest,
  Usage,
} from './provider';
import type { ProviderRef } from './providers';

/*
 * Live answers kept, for checks that run on them with no key: every request a live run sends is
 * kept as a fixture, so the checks run in every `pnpm verify`, and recorded again with
 * LIVE_CHECKS=1. A recording passes each request through to a real provider and keeps
 * what came back, but where an earlier recording answered a request sent the same way, it gives
 * that answer again, so a recording made again asks only what's sent otherwise now; a replay gives
 * each back once, to a request sent the same way, in whatever order
 * they're sent. A request is known by a hash of what it sends, so the fixture holds no prompt, and
 * a request the code now sends differently gets no answer: what was recorded isn't an answer to it.
 */

/** One request a live run sent, by a hash of what it sent, and what came back. */
export interface Recorded {
  /** A SHA-256 of the request: its kind, its messages and its cap on the answer. */
  readonly sent: string;
  /** A structured request's name for its shape ("answer"), or "text". */
  readonly name: string;
  /**
   * A SHA-256 of the JSON schema a structured request asked for, which the model is sent too: a
   * recording made again gives the answer again only to a request asking for the same.
   */
  readonly shape?: string;
  /** A structured answer's value, as the model gave it. */
  readonly value?: unknown;
  /** A text answer's words. */
  readonly text?: string;
  readonly model: string;
  readonly usage?: Usage;
}

/** A provider that passes each request on, and keeps every one it answered. */
export interface Recording extends Provider {
  readonly recorded: readonly Recorded[];
}

/** A provider that answers from a recording. */
export interface Replay extends Provider {
  /**
   * What went wrong: a request no answer left was recorded for, as it's sent otherwise now, or
   * once more. Each also fails its request, but the code that sent it may take that as any failed
   * request.
   */
  readonly problems: readonly string[];
  /** How many recorded requests haven't been sent. */
  remaining(): number;
}

/** A SHA-256 of some text, as a hex string. */
async function hashOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A hash of what a request sends, as a hex string: its kind, its messages and its cap. */
const sentOf = (name: string, { messages, maxOutputTokens }: Request): Promise<string> =>
  hashOf(
    JSON.stringify([
      name,
      messages.map(({ role, content }) => [role, content]),
      maxOutputTokens ?? null,
    ]),
  );

/** A hash of the JSON schema a structured request asks for, as the model is sent it. */
const shapeOf = (schema: z.ZodType): Promise<string> =>
  hashOf(JSON.stringify(z.toJSONSchema(schema)));

/** A stream, which a recording doesn't keep: it fails when it's read. */
const none = (): AsyncIterable<StreamEvent> => ({
  [Symbol.asyncIterator]: () => ({
    next: () => Promise.reject(new ProviderError('unavailable', 'A recording keeps no streams.')),
  }),
});

/**
 * `provider`, keeping each request it answers: what a live run sends and gets. An answer `kept`
 * from an earlier recording, to a request sent the same way, is given again and kept, each once,
 * and `provider` isn't asked; one to a structured request that asked for another shape, or kept
 * with none, is asked again.
 */
export function recording(provider: Provider, kept: readonly Recorded[] = []): Recording {
  const recorded: Recorded[] = [];
  const given = new Set<number>();

  /** The answer kept for a request sent so, not given yet, that `fits`, marked as given. */
  function again(sent: string, name: string, fits: (step: Recorded) => boolean = () => true) {
    const at = kept.findIndex(
      (step, index) => !given.has(index) && step.sent === sent && step.name === name && fits(step),
    );
    const step = kept[at];
    if (step === undefined) return undefined;
    given.add(at);
    recorded.push(step);
    return step;
  }

  return {
    id: provider.id,
    ref: provider.ref,
    capabilities: provider.capabilities,
    recorded,
    async text(request) {
      const sent = await sentOf('text', request);
      const step = again(sent, 'text');
      if (step !== undefined) return { text: step.text ?? '', model: step.model, ...usageOf(step) };
      const answer = await provider.text(request);
      recorded.push({
        sent,
        name: 'text',
        text: answer.text,
        model: answer.model,
        ...usageOf(answer),
      });
      return answer;
    },
    async structured<T>(request: StructuredRequest<T>) {
      const sent = await sentOf(request.name, request);
      const shape = await shapeOf(request.schema);
      const fits = (step: Recorded) =>
        step.shape === shape && request.schema.safeParse(step.value).success;
      const step = again(sent, request.name, fits);
      if (step !== undefined) {
        const value = request.schema.parse(step.value);
        return { value, model: step.model, ...usageOf(step) };
      }
      const answer = await provider.structured(request);
      recorded.push({
        sent,
        name: request.name,
        shape,
        value: answer.value,
        model: answer.model,
        ...usageOf(answer),
      });
      return answer;
    },
    stream: () => none(),
  };
}

const usageOf = ({ usage }: { usage?: Usage }): { usage?: Usage } =>
  usage === undefined ? {} : { usage };

export interface ReplayOptions {
  id?: string;
  ref?: ProviderRef;
  capabilities?: Partial<Capabilities>;
}

/**
 * The answers `recorded` holds, each given back once to a request sent as the one that got it was,
 * in whatever order they're sent: requests sent at once, as two versions' rewrites are, come back
 * in either order. A request that matches none left fails, and is said in
 * `problems`; a structured answer is checked against the request's shape, as a real adapter's is.
 */
export function replaying(
  recorded: readonly Recorded[],
  {
    id = 'recorded',
    ref = { kind: 'anthropic', label: 'recorded' },
    capabilities,
  }: ReplayOptions = {},
): Replay {
  const used = new Set<number>();
  let asked = 0;
  const problems: string[] = [];

  /** The recorded answer to the request sent now, or a failure where none left was sent so. */
  async function next(name: string, request: Request): Promise<Recorded> {
    asked += 1;
    const number = asked;
    const sent = await sentOf(name, request);
    const at = recorded.findIndex(
      (step, index) => !used.has(index) && step.sent === sent && step.name === name,
    );
    const step = recorded[at];
    if (step !== undefined) {
      used.add(at);
      return step;
    }
    const problem = `Request ${String(number)} (${name}) wasn’t recorded: record again.`;
    problems.push(problem);
    throw new ProviderError('invalid-output', problem);
  }

  return {
    id,
    ref,
    capabilities: {
      strong: true,
      structured: true,
      streaming: false,
      contextTokens: 200_000,
      ...capabilities,
    },
    problems,
    remaining: () => recorded.length - used.size,
    async text(request) {
      const step = await next('text', request);
      return { text: step.text ?? '', model: step.model, ...usageOf(step) };
    },
    async structured<T>(request: StructuredRequest<T>) {
      const step = await next(request.name, request);
      const parsed = request.schema.safeParse(step.value);
      if (!parsed.success) {
        problems.push(`The answer recorded for ${request.name} doesn’t fit its shape now.`);
        throw new ProviderError('invalid-output', `The answer didn’t match ${request.name}.`);
      }
      return { value: parsed.data, model: step.model, ...usageOf(step) };
    },
    stream: () => none(),
  };
}
