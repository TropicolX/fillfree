import { logger } from '../lib/logger';
import { toProviderError } from './errors';
import type {
  Provider,
  Request,
  SearchRequest,
  StreamEvent,
  StructuredRequest,
  Usage,
} from './provider';
import type { UsageApplication, UsageEntry, UsageLog } from './usage-log';

/**
 * A provider whose every request goes in the usage log (SPEC 3), under the task that asked, and
 * for the agent the application it was for at that moment (SPEC 4.9: "The usage log counts model
 * requests per application"). A failed request is logged with what went wrong, as free
 * allowances count those too. A log that can't be written never costs the answer.
 */
export function logged(
  provider: Provider,
  log: Pick<UsageLog, 'record'>,
  task: string,
  application: () => UsageApplication | undefined = () => undefined,
): Provider {
  const note = async (outcome: UsageEntry['outcome'], model = '', usage?: Usage) => {
    let forWhat: UsageApplication | undefined;
    try {
      forWhat = application();
    } catch {
      // An application that can't be named leaves the request in the log without one.
      forWhat = undefined;
    }
    await log
      .record({
        connectionId: provider.id,
        kind: provider.ref.kind,
        task,
        model,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        outcome,
        ...(forWhat === undefined ? {} : { application: forWhat }),
      })
      .catch((error: unknown) => {
        logger.warn('Usage log: could not record a request', error);
      });
  };

  async function asking<T extends { model: string; usage?: Usage }>(
    ask: () => Promise<T>,
    signal: AbortSignal | undefined,
  ): Promise<T> {
    let answer: T;
    try {
      answer = await ask();
    } catch (error) {
      await note(toProviderError(error, signal).kind);
      throw error;
    }
    await note('ok', answer.model, answer.usage);
    return answer;
  }

  async function* stream(request: Request): AsyncIterable<StreamEvent> {
    try {
      for await (const event of provider.stream(request)) {
        if (event.type === 'done') await note('ok', event.model, event.usage);
        yield event;
      }
    } catch (error) {
      await note(toProviderError(error, request.signal).kind);
      throw error;
    }
  }

  const search = provider.search?.bind(provider);
  return {
    get id() {
      return provider.id;
    },
    get ref() {
      return provider.ref;
    },
    get capabilities() {
      return provider.capabilities;
    },
    text: (request) => asking(() => provider.text(request), request.signal),
    structured: <T>(request: StructuredRequest<T>) =>
      asking(() => provider.structured(request), request.signal),
    stream,
    ...(search === undefined
      ? {}
      : {
          search: (request: SearchRequest) => asking(() => search(request), request.signal),
        }),
  };
}
