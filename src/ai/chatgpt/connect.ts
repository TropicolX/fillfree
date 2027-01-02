import { chatGptModels } from '../adapters/chatgpt';
import type { Connection } from '../connection';
import { DEFAULT_CAPABILITIES, providerFor, type Connections, type Trial } from '../connections';
import { firstToAnswer, type Made } from '../first-to-answer';
import type { Following } from '../sign-in-tab';
import { theirsFirst } from '../their-model';
import type { ChatGptAccount } from './account';
import { SignInError } from './authorize';
import type { Identity } from './id-token';

/** The connection signing in with ChatGPT makes. Signing in again replaces it. */
export const CHATGPT_CONNECTION_ID = 'chatgpt';

export interface ChatGptConnectOptions extends Following {
  connections: Pick<Connections, 'list' | 'save'>;
  /** Called once signed in, with who it is, as fillfree looks at what the plan offers. */
  onSignedIn?: ((identity: Identity) => void) | undefined;
  /** Called once it has the plan's models, as it starts trying them. */
  onTrying?: (() => void) | undefined;
  /** What the first model that answers is asked, where there's something worth asking. */
  trial?: Trial | undefined;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

/**
 * Connecting the person's ChatGPT plan, start to finish (SPEC 2.3, provider 1): signs in on
 * OpenAI's page in a tab, then makes the connection (`chatGptConnection`). Call it straight from
 * the click: the sign-in asks for OpenAI's sites first.
 */
export function connectChatGpt(
  account: Pick<ChatGptAccount, 'signIn' | 'accessToken'>,
  options: ChatGptConnectOptions,
): Promise<Made> {
  const { onSignedIn, signal, onTab } = options;
  return account.signIn({ signal, onTab }).then((identity) => {
    onSignedIn?.(identity);
    return chatGptConnection(account, options);
  });
}

/**
 * Makes the connection for a plan that's signed in to, with its models in OpenAI's own order,
 * trying each with one small request until one answers, and keeps it. Where they've signed in
 * before, the model they had is tried first. It can be changed later in settings.
 */
export async function chatGptConnection(
  account: Pick<ChatGptAccount, 'accessToken'>,
  { connections, onTrying, signal, trial, fetch }: ChatGptConnectOptions,
): Promise<Made> {
  const models = await chatGptModels((rejected) => account.accessToken(rejected), fetch);
  if (models.length === 0) {
    throw new SignInError('no-plan', 'The plan offers no models fillfree can use.');
  }
  const inOrder = await theirsFirst(models, ({ slug }) => slug, connections, CHATGPT_CONNECTION_ID);
  onTrying?.();
  return firstToAnswer(
    inOrder.map(({ slug }) => ({
      ...{ id: CHATGPT_CONNECTION_ID, kind: 'chatgpt', model: slug },
      capabilities: DEFAULT_CAPABILITIES.chatgpt,
    })),
    {
      providerOf: (connection: Connection) =>
        providerFor(connection, {
          secrets: { get: () => Promise.resolve(undefined) },
          chatgpt: account,
          ...(fetch === undefined ? {} : { fetch }),
        }),
      save: (connection) => connections.save(connection),
      ...{ signal, trial },
    },
  );
}
