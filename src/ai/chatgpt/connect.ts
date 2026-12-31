import { invariant } from '../../lib/invariant';
import { chatGptModels } from '../adapters/chatgpt';
import type { Connection } from '../connection';
import {
  DEFAULT_CAPABILITIES,
  providerFor,
  testConnection,
  type Connections,
} from '../connections';
import { toProviderError, type ProviderError, type ProviderErrorKind } from '../errors';
import { theirsFirst } from '../their-model';
import type { ChatGptAccount } from './account';
import { SignInError } from './authorize';
import type { Identity } from './id-token';

/** The connection signing in with ChatGPT makes. Signing in again replaces it. */
export const CHATGPT_CONNECTION_ID = 'chatgpt';

/** A plan's models can each refuse; a few tries find one that answers without wearing on it. */
const MOST_TRIED = 3;

/** Failures no other model on the plan would get past: the sign-in, the plan's limit, the network, a stop. */
const ENDS_CONNECT: ReadonlySet<ProviderErrorKind> = new Set([
  'auth',
  'quota',
  'network',
  'cancelled',
]);

export interface ChatGptConnectOptions {
  connections: Pick<Connections, 'list' | 'save'>;
  /** Called once signed in, with who it is, as fillfree starts trying the plan's models. */
  onSignedIn?: (identity: Identity) => void;
  signal?: AbortSignal;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

/**
 * Connecting the person's ChatGPT plan, start to finish (SPEC 2.3, provider 1): signs in on
 * OpenAI's page in a tab, then makes the connection with the plan's models in OpenAI's own order,
 * trying each with one small request until one answers, and saves it. Where they've signed in
 * before, the model they had is tried first. It can be changed later in settings. Call it straight
 * from the click: the sign-in asks for OpenAI's sites first.
 */
export function connectChatGpt(
  account: Pick<ChatGptAccount, 'signIn' | 'accessToken'>,
  options: ChatGptConnectOptions,
): Promise<{ connection: Connection; identity: Identity }> {
  const { connections, onSignedIn, signal, fetch } = options;
  return account.signIn(signal).then(async (identity) => {
    onSignedIn?.(identity);
    const models = await chatGptModels((rejected) => account.accessToken(rejected), fetch);
    if (models.length === 0) {
      throw new SignInError('no-plan', 'The plan offers no models fillfree can use.');
    }
    let last: ProviderError | undefined;
    const inOrder = await theirsFirst(
      models,
      ({ slug }) => slug,
      connections,
      CHATGPT_CONNECTION_ID,
    );
    for (const model of inOrder.slice(0, MOST_TRIED)) {
      const connection: Connection = {
        id: CHATGPT_CONNECTION_ID,
        kind: 'chatgpt',
        model: model.slug,
        capabilities: DEFAULT_CAPABILITIES.chatgpt,
      };
      try {
        const provider = await providerFor(connection, {
          secrets: { get: () => Promise.resolve(undefined) },
          chatgpt: account,
          ...(fetch === undefined ? {} : { fetch }),
        });
        await testConnection(provider, signal);
      } catch (error) {
        last = toProviderError(error, signal);
        if (ENDS_CONNECT.has(last.kind)) throw last;
        continue;
      }
      await connections.save(connection);
      return { connection, identity };
    }
    // Every model tried refused; the last one's failure says how.
    invariant(last, 'A model was tried, so one failure has been kept.');
    throw last;
  });
}
