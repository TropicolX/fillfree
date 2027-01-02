import { invariant } from '../lib/invariant';
import { chatGptModels } from './adapters/chatgpt';
import { keyName, type Connection } from './connection';
import {
  DEFAULT_BASE_URL,
  DEFAULT_CAPABILITIES,
  providerFor,
  testConnection,
  type Connections,
  type ProviderDeps,
} from './connections';
import { ProviderError } from './errors';
import {
  freeOpenRouterModels,
  isFreeOpenRouterModel,
  listModels,
  type ModelChoice,
} from './models';
import { keeping } from './not-kept';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';

/*
 * Changing the model a connection uses, as settings does: the connect pages say it
 * can be changed there, and a model that's gone sends people there to pick another.
 */

/** A model a connection could use. `structured` is known only for OpenRouter's free models. */
export interface OfferedModel extends ModelChoice {
  /** Whether it takes a strict JSON schema. */
  structured?: boolean;
}

/** Whether a connection has more than one model to choose from here. */
export const canChangeModel = ({ kind }: Connection): boolean =>
  kind !== 'chrome-ai' && kind !== 'desktop';

/**
 * The models a connection could use instead of the one it has: its provider's own list, asked for
 * with the key or the sign-in the connection already has, so nothing is typed again. The free
 * connection made by "Connect with OpenRouter" is offered only the account's free models, so a
 * change here never starts spending the person's money.
 */
export async function modelsFor(
  connection: Connection,
  deps: ProviderDeps,
): Promise<OfferedModel[]> {
  const { id, kind } = connection;
  const send = deps.fetch === undefined ? {} : { fetch: deps.fetch };
  if (kind === 'chrome-ai' || kind === 'desktop') return [];
  if (kind === 'chatgpt') {
    const account = deps.chatgpt;
    invariant(account, 'A ChatGPT connection needs the ChatGPT account.');
    const models = await chatGptModels((rejected) => account.accessToken(rejected), deps.fetch);
    return models.map(({ slug, name }) => ({ id: slug, name }));
  }
  const apiKey = (await deps.secrets.get(keyName(id))) ?? undefined;
  if (id === FREE_CONNECTION_ID) return freeOpenRouterModels({ apiKey, ...send });
  const baseUrl = connection.baseUrl ?? DEFAULT_BASE_URL[kind];
  return listModels(kind, { apiKey, baseUrl, ...send });
}

/**
 * Tries `model` on the connection with one small request, and changes the connection to it only
 * once it answers, so a model that doesn't work is never kept. The request goes out with the key
 * the connection has. What the connection can do follows the model: the input it says it takes,
 * or else what's careful for its kind, since the last model's figure says nothing about this one.
 * A model that costs money is refused on the free connection, with nothing sent.
 */
export async function changeModel(
  connection: Connection,
  model: OfferedModel,
  {
    connections,
    deps,
    signal,
  }: { connections: Pick<Connections, 'setModel'>; deps: ProviderDeps; signal?: AbortSignal },
): Promise<Connection> {
  // The free connection only ever takes a free model (SPEC 2.3), whatever list the caller holds:
  // refused here, before any request, since even the try would be paid for.
  if (connection.id === FREE_CONNECTION_ID && !isFreeOpenRouterModel(model.id)) {
    throw new ProviderError(
      'model-not-found',
      `${model.id} isn’t one of OpenRouter’s free models.`,
    );
  }
  const changed: Connection = {
    ...connection,
    model: model.id,
    capabilities: {
      ...connection.capabilities,
      contextTokens: model.contextTokens ?? DEFAULT_CAPABILITIES[connection.kind].contextTokens,
      ...(model.structured === undefined ? {} : { structured: model.structured }),
    },
  };
  await testConnection(await providerFor(changed, deps), signal);
  // Stopped as the answer came in: the person called it off, so nothing is kept.
  signal?.throwIfAborted();
  await keeping(connections.setModel(changed.id, changed.model, changed.capabilities));
  return changed;
}
