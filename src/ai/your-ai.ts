import type { Connection } from './connection';
import type { Connections } from './connections';
import type { Provider } from './provider';
import type { RetryOptions } from './retry';
import { route } from './router';
import { NoRouteError, runTask, type Task, type TaskContext } from './run-task';
import { watchAllowance, type Spent } from './spent';

/** The person's connections, their default, and when each used-up free allowance comes back. */
export type YourConnections = Pick<
  Connections,
  'list' | 'default' | 'spent' | 'spend' | 'keepLimit'
>;

/** The person's AIs as a page can use them, ready for the router. */
export interface YourAis {
  connected: Provider[];
  defaultId?: string;
  spent: Spent;
}

/**
 * The person's AIs, each set up here and watched for a used-up free allowance, which is kept for
 * every page to pass by until it comes back (SPEC 4.9's "Running out"). A connection that can't be
 * set up here, such as one whose key has gone, is left out rather than failing the rest. Where
 * they have one and Chrome's built-in AI is ready on this device (`onDevice`), it joins them for
 * light tasks, unless it's one of theirs already. With none, nothing joins: they chose no AI.
 */
export async function yourAis(
  connections: YourConnections,
  build: (connection: Connection) => Promise<Provider>,
  onDevice?: () => Promise<Provider | undefined>,
): Promise<YourAis> {
  const [list, chosen, spent] = await Promise.all([
    connections.list(),
    connections.default(),
    connections.spent(),
  ]);
  const built = await Promise.all(list.map((connection) => build(connection).catch(() => null)));
  const spend = async (id: string, until: number, limit?: number) => {
    await connections.spend(id, until);
    if (limit !== undefined) await connections.keepLimit(id, limit);
  };
  const connected = built.flatMap((provider) =>
    provider === null ? [] : [watchAllowance(provider, spend)],
  );
  if (connected.length > 0 && !list.some(({ kind }) => kind === 'chrome-ai')) {
    const ready = await onDevice?.().catch(() => undefined);
    if (ready !== undefined) connected.push(ready);
  }
  return { connected, spent, ...(chosen === undefined ? {} : { defaultId: chosen.id }) };
}

export interface YourAiOptions {
  connections: YourConnections;
  /** The provider a connection stands for: `providerFor` with this page's browser pieces. */
  build: (connection: Connection) => Promise<Provider>;
  log: TaskContext['log'];
  /** The application the task is for, logged with its requests (`TaskContext.application`). */
  application?: TaskContext['application'];
  /** Chrome's built-in AI where it's ready on this device, for light tasks (`readyOnDevice`). */
  onDevice?: () => Promise<Provider | undefined>;
  /** Told just before a request goes out, once a connected AI can take the task. */
  onSending?: () => void;
  signal?: AbortSignal;
  /** The failures worth another try, where a task is safe to repeat (`RetryOptions.retryOn`). */
  retryOn?: RetryOptions['retryOn'];
}

/**
 * Runs a task on the person's own AI (SPEC 3): their connections (`yourAis`), their default, and
 * the router's choice among them. When none can take the task, it throws a NoRouteError before
 * anything is sent, and `onSending` isn't told, so a screen never says an AI is working when none
 * is.
 */
export async function runOnYourAi<T>(
  task: Task<T>,
  { connections, build, onDevice, log, application, onSending, signal, retryOn }: YourAiOptions,
): Promise<T> {
  const { connected, defaultId, spent } = await yourAis(connections, build, onDevice);
  const routed = route(task.needs, connected, defaultId, spent);
  if (!routed.ok) throw new NoRouteError(routed.reason, routed.until);
  onSending?.();
  return runTask(task, {
    connected,
    log,
    spent,
    ...(defaultId === undefined ? {} : { defaultId }),
    ...(application === undefined ? {} : { application }),
    ...(signal === undefined ? {} : { signal }),
    ...(retryOn === undefined ? {} : { retry: { retryOn } }),
  });
}
