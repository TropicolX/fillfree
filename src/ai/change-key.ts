import { keyName, type Connection } from './connection';
import { providerFor, testConnection, type Connections, type ProviderDeps } from './connections';
import { ProviderError } from './errors';
import { FREE_CONNECTION_ID } from './openrouter/free-connection';
import { PROVIDERS, type ProviderKind } from './providers';

/*
 * Giving a connection a new key, as settings does: when a provider refuses a key,
 * its message tells the person to paste it again in settings.
 */

/** Whether a kind's connections send a key: the person's own, one a server may ask for, or none. */
export const KEY_KEPT: Readonly<Record<ProviderKind, 'always' | 'maybe' | 'never'>> = {
  chatgpt: 'never',
  gemini: 'always',
  'chrome-ai': 'never',
  ollama: 'never',
  'lm-studio': 'never',
  local: 'maybe',
  openai: 'always',
  anthropic: 'always',
  openrouter: 'always',
  compatible: 'maybe',
};

/**
 * Whether the person can paste a key for this connection: always for their own key, maybe for a
 * server that may ask for one, never where there's none to paste. The key "Connect with
 * OpenRouter" made was signed in for, not pasted, so that connection is connected again instead.
 */
export const pastedKey = (connection: Connection): 'always' | 'maybe' | 'never' =>
  connection.id === FREE_CONNECTION_ID ? 'never' : KEY_KEPT[connection.kind];

/**
 * Tries the connection with `key` in place of the one it has, with one small request to the model
 * it uses, and keeps the key only once that answers: a key that doesn't work never replaces one
 * that might. With no key, for a server that asks for none any more, it's tried without one and
 * the old key is dropped. Only this connection's key is stood in for; nothing else about it
 * changes, its place in the list included. Refused, with nothing sent, where there's no key to
 * paste.
 */
export async function changeKey(
  connection: Connection,
  key: string | undefined,
  {
    connections,
    deps,
    signal,
  }: { connections: Pick<Connections, 'setKey'>; deps: ProviderDeps; signal?: AbortSignal },
): Promise<void> {
  const pasted = key?.trim() === '' ? undefined : key?.trim();
  const takes = pastedKey(connection);
  if (takes === 'never' || (takes === 'always' && pasted === undefined)) {
    const { name } = PROVIDERS[connection.kind];
    throw new ProviderError(
      'auth',
      takes === 'never' ? `${name} takes no key to paste.` : `${name} needs a key.`,
    );
  }
  const mine = keyName(connection.id);
  const provider = await providerFor(connection, {
    ...deps,
    secrets: { get: (name) => (name === mine ? Promise.resolve(pasted) : deps.secrets.get(name)) },
  });
  await testConnection(provider, signal);
  // Stopped as the answer came in: the person called it off, so nothing is kept.
  signal?.throwIfAborted();
  await connections.setKey(connection.id, pasted);
}
