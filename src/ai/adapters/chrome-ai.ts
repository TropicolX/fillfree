import { z } from 'zod';
import { ON_DEVICE_ID } from '../connection';
import { ProviderError } from '../errors';
import type { Capabilities, Message, Provider, Request, StreamEvent } from '../provider';

/**
 * The slice of Chrome's Prompt API fillfree uses: the `LanguageModel` global that Chrome gives
 * extension pages (developer.chrome.com/docs/ai/prompt-api). Taken as a parameter, so tests can
 * pass a fake and Firefox, which has none, gets `undefined`.
 */
export interface LanguageModelApi {
  availability(options: SessionOptions): Promise<Availability>;
  create(options: SessionOptions & CreateOptions): Promise<LanguageModelSession>;
}

export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

export interface LanguageModelSession {
  prompt(input: string, options?: PromptOptions): Promise<string>;
  promptStreaming(input: string, options?: PromptOptions): ReadableStream<string>;
  destroy(): void;
}

interface SessionOptions {
  expectedInputs: readonly { type: 'text'; languages: readonly string[] }[];
  expectedOutputs: readonly { type: 'text'; languages: readonly string[] }[];
}

interface CreateOptions {
  initialPrompts?: readonly { role: Message['role']; content: string }[];
  signal?: AbortSignal;
  monitor?: (monitor: EventTarget) => void;
}

interface PromptOptions {
  signal?: AbortSignal;
  responseConstraint?: object;
}

/** fillfree asks and answers in English. The same options go to availability() and create(). */
const OPTIONS: SessionOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

/** Gemini Nano: on the device, light tasks only (SPEC 2.3), so the router sends heavy ones elsewhere. */
export const CHROME_AI: Capabilities = {
  strong: false,
  structured: true,
  streaming: true,
  contextTokens: 4_000,
};

const MODEL = 'gemini-nano';

/** Chrome's `LanguageModel`, in a browser that has one. */
export const browserLanguageModel = (): LanguageModelApi | undefined =>
  (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;

/** Whether Chrome's built-in AI can run here, and whether its model still has to download. */
export async function chromeAiStatus(
  api: LanguageModelApi | undefined,
): Promise<Availability | 'unsupported'> {
  if (!api) return 'unsupported';
  try {
    return await api.availability(OPTIONS);
  } catch {
    return 'unavailable';
  }
}

/**
 * Chrome's built-in AI where it's ready on this device, for light tasks beside the person's own AI
 * (SPEC 2.3: "a bonus"). Nothing where it can't run here, or where its model still has to
 * download, which only a press can start.
 */
export async function readyOnDevice(
  api: LanguageModelApi | undefined,
): Promise<Provider | undefined> {
  if (api === undefined || (await chromeAiStatus(api)) !== 'available') return undefined;
  return chromeAi({ id: ON_DEVICE_ID, api });
}

/**
 * Downloads the model, reporting progress from 0 to 1. Chrome only starts a download after the
 * user does something, so call this from a click.
 */
export async function downloadChromeAi(
  api: LanguageModelApi,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const session = await api
    .create({
      ...OPTIONS,
      signal,
      monitor: (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          onProgress((event as Event & { loaded: number }).loaded);
        });
      },
    })
    .catch((error: unknown) => {
      throw fromChrome(error, signal);
    });
  session.destroy();
}

/**
 * Chrome's built-in AI (SPEC 2.3, provider 3). Each request gets its own session: fillfree's system
 * messages and earlier turns open it, and the last user message is the prompt.
 */
export function chromeAi(config: {
  id: string;
  api: LanguageModelApi;
  capabilities?: Capabilities;
}): Provider {
  async function open(request: Request): Promise<{ session: LanguageModelSession; input: string }> {
    const last = request.messages.at(-1);
    if (last?.role !== 'user') {
      throw new ProviderError('bad-request', 'A prompt must end with what the user asks.');
    }
    const session = await config.api
      .create({ ...OPTIONS, initialPrompts: opening(request.messages), signal: request.signal })
      .catch((error: unknown) => {
        throw fromChrome(error, request.signal);
      });
    return { session, input: last.content };
  }

  async function ask(request: Request, constraint?: object): Promise<string> {
    const { session, input } = await open(request);
    try {
      return await session.prompt(input, {
        signal: request.signal,
        ...(constraint ? { responseConstraint: constraint } : {}),
      });
    } catch (error) {
      throw fromChrome(error, request.signal);
    } finally {
      session.destroy();
    }
  }

  return {
    id: config.id,
    ref: { kind: 'chrome-ai' },
    capabilities: config.capabilities ?? CHROME_AI,

    text: async (request) => ({ text: await ask(request), model: MODEL }),

    async structured(request) {
      const { $schema: _dialect, ...schema } = z.toJSONSchema(request.schema);
      const answer = await ask(request, schema);
      let json: unknown;
      try {
        json = JSON.parse(answer);
      } catch {
        throw new ProviderError('invalid-output', `The answer for ${request.name} wasn't JSON.`);
      }
      const parsed = request.schema.safeParse(json);
      if (!parsed.success) {
        throw new ProviderError('invalid-output', `The answer didn't match ${request.name}.`);
      }
      return { value: parsed.data, model: MODEL };
    },

    async *stream(request): AsyncGenerator<StreamEvent> {
      const { session, input } = await open(request);
      let reader: ReadableStreamDefaultReader<string> | undefined;
      try {
        // Inside the try: a stream that can't start still closes its session, and says why.
        reader = session.promptStreaming(input, { signal: request.signal }).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) yield { type: 'text', text: value };
        }
      } catch (error) {
        throw fromChrome(error, request.signal);
      } finally {
        reader?.releaseLock();
        // Destroying the session also stops a prompt the reader left unfinished.
        session.destroy();
      }
      yield { type: 'done', model: MODEL };
    },
  };
}

/**
 * The turns a session opens with: every system message merged into one, first (the Prompt API
 * takes one, and only first), then the earlier turns, leaving out the last, which is the prompt.
 */
function opening(messages: readonly Message[]) {
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const turns = messages.slice(0, -1).filter((message) => message.role !== 'system');
  return [...(system ? [{ role: 'system' as const, content: system }] : []), ...turns];
}

/** Chrome reports failures as DOMExceptions; their names say which. */
function fromChrome(error: unknown, signal?: AbortSignal): ProviderError {
  if (error instanceof ProviderError) return error;
  const name = error instanceof DOMException ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  if (signal?.aborted || name === 'AbortError') {
    return new ProviderError('cancelled', 'Stopped by the user');
  }
  if (name === 'QuotaExceededError') return new ProviderError('too-large', message);
  if (name === 'NotSupportedError' || name === 'NotAllowedError' || name === 'InvalidStateError') {
    return new ProviderError('unavailable', message);
  }
  return new ProviderError('bad-request', message);
}
