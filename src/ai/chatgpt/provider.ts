import { chatGpt } from '../adapters/chatgpt';
import type { Capabilities, Provider } from '../provider';
import type { ChatGptAccount } from './account';

/**
 * The person's ChatGPT plan as a provider (SPEC 2.3, provider 1): the adapter, taking each
 * request's token from their sign-in. A token OpenAI refuses makes the account refresh it.
 */
export function chatGptProvider(
  account: Pick<ChatGptAccount, 'accessToken'>,
  connection: { id: string; model: string; capabilities: Capabilities },
  send?: typeof fetch,
): Provider {
  return chatGpt({
    ...connection,
    token: (rejected) => account.accessToken(rejected),
    ...(send === undefined ? {} : { fetch: send }),
  });
}
