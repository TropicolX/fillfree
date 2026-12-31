import { invariant } from '../../lib/invariant';
import { FREE_CONNECTION_ID, keyName, type Connection } from '../connection';
import {
  freeModelCapabilities,
  providerFor,
  testConnection,
  type Connections,
} from '../connections';
import { toProviderError, type ProviderError, type ProviderErrorKind } from '../errors';
import { freeOpenRouterModels } from '../models';
import { theirsFirst } from '../their-model';
import { connectOpenRouter, type ConnectBrowser, type ConnectOptions } from './connect';
import { OpenRouterSignInError } from './sign-in';

// Kept with the connection's model, so the AI layer can name it without importing this module.
export { FREE_CONNECTION_ID } from '../connection';

/** Failed requests count against the day's free allowance (50 without credits), so few are tried. */
const MOST_TRIED = 3;

/** Failures no other free model would get past: the key, the day's allowance, the network, a stop. */
const ENDS_CONNECT: ReadonlySet<ProviderErrorKind> = new Set([
  'auth',
  'quota',
  'network',
  'cancelled',
]);

export interface FreeConnectOptions extends ConnectOptions {
  connections: Pick<Connections, 'list' | 'save'>;
  /** Called once the sign-in has given a key, as fillfree starts trying the free models. */
  onSignedIn?: () => void;
}

/**
 * Connect with OpenRouter, start to finish (SPEC 2.3): signs in on OpenRouter's page, then makes
 * the connection with one of the account's free models, and gives it back. Call it straight from
 * the click: the sign-in asks the browser for OpenRouter's sites before anything else.
 */
export function connectFreeOpenRouter(
  browser: ConnectBrowser,
  options: FreeConnectOptions,
): Promise<Connection> {
  return connectOpenRouter(browser, options).then((key) => {
    options.onSignedIn?.();
    return freeConnection(key, options);
  });
}

/**
 * Makes the connection for an OpenRouter key: takes the account's free models in OpenRouter's
 * order, tries them one at a time with a small request until one answers, and saves that
 * connection with the key. Where they've signed in before, the model they had is tried first. A
 * free model that's busy, gone or broken gives way to the next, up to
 * three; a refused key or a used-up day stops at once, since no other free model would help.
 */
export async function freeConnection(
  key: string,
  { connections, fetch, signal }: FreeConnectOptions,
): Promise<Connection> {
  const send = fetch === undefined ? {} : { fetch };
  const models = await freeOpenRouterModels({ apiKey: key, ...send });
  if (models.length === 0) {
    throw new OpenRouterSignInError('no-free-models', 'The account has no free models to use.');
  }
  let last: ProviderError | undefined;
  const inOrder = await theirsFirst(models, ({ id }) => id, connections, FREE_CONNECTION_ID);
  for (const model of inOrder.slice(0, MOST_TRIED)) {
    const connection: Connection = {
      id: FREE_CONNECTION_ID,
      kind: 'openrouter',
      model: model.id,
      capabilities: freeModelCapabilities(model),
    };
    try {
      const provider = await providerFor(connection, {
        secrets: {
          get: (name) => Promise.resolve(name === keyName(FREE_CONNECTION_ID) ? key : undefined),
        },
        ...send,
      });
      await testConnection(provider, signal);
    } catch (error) {
      last = toProviderError(error, signal);
      if (ENDS_CONNECT.has(last.kind)) throw last;
      continue;
    }
    await connections.save(connection, key);
    return connection;
  }
  // Every model tried was busy, gone or broken; the last one's failure says how.
  invariant(last, 'A free model was tried, so one failure has been kept.');
  throw last;
}
