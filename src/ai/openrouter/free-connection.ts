import { FREE_CONNECTION_ID, keyName } from '../connection';
import { freeModelCapabilities, providerFor, type Connections, type Trial } from '../connections';
import { firstToAnswer, type Made } from '../first-to-answer';
import { freeOpenRouterModels } from '../models';
import { theirsFirst } from '../their-model';
import { connectOpenRouter, type ConnectBrowser, type ConnectOptions } from './connect';
import { OpenRouterSignInError } from './sign-in';

// Kept with the connection's model, so the AI layer can name it without importing this module.
export { FREE_CONNECTION_ID } from '../connection';

export interface FreeConnectOptions extends ConnectOptions {
  connections: Pick<Connections, 'list' | 'save'>;
  /** Called with the key the sign-in gave, as fillfree looks for the account's free models. */
  onSignedIn?: ((key: string) => void) | undefined;
  /** Called once it has them, as it starts trying them. */
  onTrying?: (() => void) | undefined;
  /** What the first model that answers is asked, where there's something worth asking. */
  trial?: Trial | undefined;
}

/**
 * Connect with OpenRouter, start to finish (SPEC 2.3): signs in on OpenRouter's page, then makes
 * the connection with one of the account's free models, and gives it back. Call it straight from
 * the click: the sign-in asks the browser for OpenRouter's sites before anything else.
 */
export function connectFreeOpenRouter(
  browser: ConnectBrowser,
  options: FreeConnectOptions,
): Promise<Made> {
  return connectOpenRouter(browser, options).then((key) => {
    options.onSignedIn?.(key);
    return freeConnection(key, options);
  });
}

/**
 * Makes the connection for an OpenRouter key: takes the account's free models in OpenRouter's
 * order, tries them one at a time with a small request until one answers, and saves that
 * connection with the key. Where they've signed in before, the model they had is tried first. A
 * free model that's busy, gone or broken gives way to the next, up to three, as failed requests
 * count against the day's free allowance (50 without credits).
 */
export async function freeConnection(
  key: string,
  { connections, onTrying, fetch, signal, trial }: FreeConnectOptions,
): Promise<Made> {
  const send = fetch === undefined ? {} : { fetch };
  const models = await freeOpenRouterModels({ apiKey: key, ...send });
  if (models.length === 0) {
    throw new OpenRouterSignInError('no-free-models', 'The account has no free models to use.');
  }
  const inOrder = await theirsFirst(models, ({ id }) => id, connections, FREE_CONNECTION_ID);
  onTrying?.();
  return firstToAnswer(
    inOrder.map((model) => ({
      ...{ id: FREE_CONNECTION_ID, kind: 'openrouter', model: model.id },
      capabilities: freeModelCapabilities(model),
    })),
    {
      providerOf: (connection) =>
        providerFor(connection, {
          secrets: {
            get: (name) => Promise.resolve(name === keyName(FREE_CONNECTION_ID) ? key : undefined),
          },
          ...send,
        }),
      save: (connection) => connections.save(connection, key),
      ...{ signal, trial },
    },
  );
}
