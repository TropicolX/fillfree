import { logger } from '../lib/logger';
import { ProviderError, toProviderError } from './errors';
import type { Provider, TextAnswer, Usage } from './provider';
import { withRetry, type RetryOptions } from './retry';
import { route, type Needs, type NoRoute } from './router';
import { usedUpUntil, type Spent } from './spent';
import type { UsageApplication, UsageLog } from './usage-log';

/** One job for a model, such as tailoring a resume. Agents are built from these. */
export interface Task<T> {
  /** Names the task in the usage log ("tailor resume"). */
  name: string;
  needs: Needs;
  run(provider: Provider, signal?: AbortSignal): Promise<Ran<T>>;
}

/** Which model answered, and what its request used. */
type Used = Pick<TextAnswer, 'model' | 'usage'>;

/**
 * What a task gives back. One that has what it needs before its request has ended, as some of an
 * answer can be enough, gives that at once, and what the request used once it ends (`ends`).
 */
export type Ran<T> = { value: T } & (
  (Used & { ends?: never }) | { ends: Promise<Used>; model?: never; usage?: never }
);

export interface TaskContext {
  connected: readonly Provider[];
  defaultId?: string;
  /** When each used-up free allowance comes back, so the router passes those by (SPEC 4.9). */
  spent?: Spent;
  log: Pick<UsageLog, 'record'>;
  /**
   * The application the task is for, where it's one (SPEC 4.14's request budget: "Every request
   * counts toward the per-application budget in the usage log"), logged with each of its requests.
   */
  application?: UsageApplication;
  signal?: AbortSignal;
  /** Told before each retry, so the UI can say "trying again in 8 seconds". */
  onRetry?: RetryOptions['onRetry'];
  /** Retry settings; tests pass a sleep that doesn't wait. */
  retry?: Omit<RetryOptions, 'signal' | 'onRetry'>;
}

/**
 * No connected provider can do the task; `reason` says what the user can do about it, and `until`,
 * where every free allowance is used up, when the first comes back.
 */
export class NoRouteError extends Error {
  override name = 'NoRouteError';
  constructor(
    readonly reason: NoRoute,
    readonly until?: number,
  ) {
    super(`No connected AI can do this: ${reason}`);
  }
}

/**
 * Runs a task on the provider the router picks (SPEC 3): retries rate limits with backoff, stops when
 * cancelled, and logs every request, failed tries included, in the usage log. A used-up daily
 * allowance isn't retried: the task moves to the next free provider that can do it, once each, and
 * never to a paid key (SPEC 4.9's "Running out"). Chrome's built-in AI is a bonus (SPEC 2.3), so a
 * light task it fails goes on to the next AI that can do it. A failure comes back as a
 * ProviderError, ready for describeError.
 */
export async function runTask<T>(task: Task<T>, context: TaskContext): Promise<T> {
  let spent = context.spent ?? {};
  let connected = context.connected;
  let routed = route(task.needs, connected, context.defaultId, spent);
  if (!routed.ok) throw new NoRouteError(routed.reason, routed.until);
  const tried = new Set<string>();
  for (;;) {
    const { provider } = routed;
    tried.add(provider.id);
    try {
      return await runOn(provider, task, context);
    } catch (error) {
      const until = usedUpUntil(error);
      if (until !== undefined) spent = { ...spent, [provider.id]: until };
      else if (onDeviceFailed(provider, error)) {
        connected = connected.filter(({ id }) => id !== provider.id);
      } else throw error;
      const next = route(task.needs, connected, context.defaultId, spent);
      if (!next.ok || tried.has(next.provider.id)) throw error;
      routed = next;
    }
  }
}

/** Chrome's built-in AI couldn't do it, for any reason but the person stopping it. */
const onDeviceFailed = (provider: Provider, error: unknown) =>
  provider.ref.kind === 'chrome-ai' &&
  !(error instanceof ProviderError && error.kind === 'cancelled');

/** The task on one provider, with retries for rate limits, every request in the usage log. */
async function runOn<T>(provider: Provider, task: Task<T>, context: TaskContext): Promise<T> {
  const note = (outcome: Parameters<UsageLog['record']>[0]['outcome'], model = '', usage?: Usage) =>
    context.log
      .record({
        connectionId: provider.id,
        kind: provider.ref.kind,
        task: task.name,
        model,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        outcome,
        ...(context.application === undefined ? {} : { application: context.application }),
      })
      // A log that can't be written never costs the user their answer.
      .catch((error: unknown) => {
        logger.warn('Usage log: could not record a request', error);
      });

  // One entry per request. A failed try is logged before the wait for the next one; the catch logs
  // the try that ended the run, and nothing when no try followed the last one logged (stopped before
  // the first try, or during a wait).
  let tries = 0;
  let logged = 0;
  try {
    const answer = await withRetry(
      () => {
        tries++;
        return task.run(provider, context.signal);
      },
      {
        ...context.retry,
        signal: context.signal,
        onRetry: (info) => {
          logged = tries;
          void note(info.error.kind);
          context.onRetry?.(info);
        },
      },
    );
    if (answer.ends !== undefined) {
      // Nobody waits for it, and it's a request all the same: it's logged as it ends.
      void answer.ends.then(
        ({ model, usage }) => note('ok', model, usage),
        (error: unknown) => note(toProviderError(error, context.signal).kind),
      );
    } else await note('ok', answer.model, answer.usage);
    return answer.value;
  } catch (thrown) {
    const error = toProviderError(thrown, context.signal);
    if (tries > logged) await note(error.kind);
    throw error;
  }
}
