import type { Connection } from './connection';
import type { Connections } from './connections';

/**
 * Removes a connection, as settings' "Remove" does. The ChatGPT plan's sign-in is ended at OpenAI
 * first, while its tokens are still here to revoke; `confirmed` says whether OpenAI confirmed it,
 * and is true for every other kind.
 *
 * If OpenAI doesn't confirm a sign-out and forgetting the connection then fails, that answer is kept
 * for the next try. Signing out again there finds nothing left to revoke and comes back confirmed,
 * so without it the person would never be told the first one wasn't.
 */
export function connectionRemover(
  connections: Pick<Connections, 'remove'>,
  chatgpt: { signOut(): Promise<{ confirmed: boolean }> },
): (connection: Connection) => Promise<{ confirmed: boolean }> {
  let unconfirmed = false;
  return async (connection) => {
    if (connection.kind !== 'chatgpt') {
      await connections.remove(connection.id);
      return { confirmed: true };
    }
    // Asked every time, in case they've signed in again since a try that failed.
    const { confirmed } = await chatgpt.signOut();
    unconfirmed ||= !confirmed;
    await connections.remove(connection.id);
    const answer = { confirmed: !unconfirmed };
    unconfirmed = false;
    return answer;
  };
}
