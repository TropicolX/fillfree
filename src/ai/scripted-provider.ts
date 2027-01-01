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

/** One answer the scripted provider gives, in the order the script lists them. */
export type ScriptStep =
  | { text: string; usage?: Usage }
  | { value: unknown; usage?: Usage }
  /** An answer in a shape as it's typed: each piece of its JSON, and a promise where it waits. */
  | { typed: readonly (string | Promise<unknown>)[]; usage?: Usage }
  | { stream: readonly string[]; usage?: Usage }
  | { error: ProviderError };

/** The steps that give one of these. */
type StepOf<K extends string> = K extends unknown ? Extract<ScriptStep, Record<K, unknown>> : never;

export interface ScriptedProvider extends Provider {
  /** Every request it was sent, in order, so a test can check what a model would have seen. */
  readonly requests: readonly Request[];
  /** How many steps are left. */
  remaining(): number;
}

export interface ScriptOptions {
  id?: string;
  ref?: ProviderRef;
  capabilities?: Partial<Capabilities>;
}

const MODEL = 'scripted';

/**
 * A provider that plays back a script instead of calling a model, so tests are deterministic (SPEC 6).
 * It behaves like a real adapter where tests rely on it: a cancelled request fails as `cancelled`, and
 * a structured answer that doesn't match its schema fails as `invalid-output`.
 */
export function scriptedProvider(
  steps: readonly ScriptStep[],
  {
    id = 'scripted',
    ref = { kind: 'compatible', label: 'scripted' },
    capabilities,
  }: ScriptOptions = {},
): ScriptedProvider {
  const queue = [...steps];
  const requests: Request[] = [];

  const next = <K extends 'text' | 'value' | 'typed' | 'stream'>(
    request: Request,
    ...kinds: readonly K[]
  ) => {
    throwIfCancelled(request.signal);
    requests.push(request);
    const step = queue.shift();
    if (!step) throw new Error(`The script ran out: answer ${requests.length} was asked for.`);
    if ('error' in step) throw step.error;
    if (!kinds.some((kind) => kind in step)) {
      throw new Error(`Answer ${requests.length} in the script isn’t a ${kinds[0]} answer.`);
    }
    return step as StepOf<K>;
  };

  return {
    id,
    ref,
    capabilities: {
      strong: true,
      structured: true,
      streaming: true,
      contextTokens: 200_000,
      ...capabilities,
    },
    requests,
    remaining: () => queue.length,

    text: (request) =>
      settle(() => {
        const step = next(request, 'text');
        return { text: step.text, model: MODEL, usage: step.usage };
      }),

    structured: async (request) => {
      const step = next(request, 'value', 'typed');
      const value = 'typed' in step ? await typedOut(step.typed, request) : step.value;
      const parsed = request.schema.safeParse(value);
      if (!parsed.success) {
        throw new ProviderError('invalid-output', `The answer didn’t match ${request.name}.`);
      }
      return { value: parsed.data, model: MODEL, usage: step.usage };
    },

    // Like a real stream, nothing happens (not even a failure) until the caller starts reading.
    stream: (request) => streamSteps(() => next(request, 'stream'), request.signal),
  };
}

/** Types an answer's JSON out, telling the request all of it so far at each piece. */
async function typedOut(
  pieces: readonly (string | Promise<unknown>)[],
  { onText, signal }: Pick<StructuredRequest<unknown>, 'onText' | 'signal'>,
): Promise<unknown> {
  let soFar = '';
  for (const piece of pieces) {
    await piece;
    throwIfCancelled(signal);
    if (typeof piece !== 'string') continue;
    soFar += piece;
    onText?.(soFar);
  }
  return JSON.parse(soFar);
}

async function* streamSteps(
  take: () => { stream: readonly string[]; usage?: Usage },
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const step = take();
  for (const text of step.stream) {
    // A real stream arrives over time; yielding to the event loop lets a test cancel part way.
    await Promise.resolve();
    throwIfCancelled(signal);
    yield { type: 'text', text };
  }
  yield { type: 'done', model: MODEL, usage: step.usage };
}

function throwIfCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new ProviderError('cancelled', 'Stopped by the user');
}

/** Runs `answer` as a promise, so a step that throws becomes a rejection, as a real request's would. */
function settle<T>(answer: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(answer());
  });
}
