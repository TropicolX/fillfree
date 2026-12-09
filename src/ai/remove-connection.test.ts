import { describe, expect, it } from 'vitest';
import type { Connection } from './connection';
import { DEFAULT_CAPABILITIES } from './connections';
import { connectionRemover } from './remove-connection';

const connection = (id: string, kind: Connection['kind']): Connection => ({
  id,
  kind,
  model: 'a-model',
  capabilities: DEFAULT_CAPABILITIES[kind],
});

/** A store that forgets connections, failing the first `failures` times, and a ChatGPT sign-in. */
function standIns({ failures = 0, confirmed = true } = {}) {
  const did: string[] = [];
  let left = failures;
  let signedIn = true;
  return {
    did,
    connections: {
      remove: (id: string) => {
        if (left > 0) {
          left -= 1;
          did.push(`couldn't forget ${id}`);
          return Promise.reject(new Error('IndexedDB closed'));
        }
        did.push(`forgot ${id}`);
        return Promise.resolve();
      },
    },
    chatgpt: {
      // As the real account does: once signed out there's nothing left to revoke, so a second
      // sign-out comes back confirmed whatever the first one was told.
      signOut: () => {
        did.push('signed out');
        const answer = { confirmed: signedIn ? confirmed : true };
        signedIn = false;
        return Promise.resolve(answer);
      },
    },
  };
}

describe('removing a connection', () => {
  it('forgets a key or a server, with no sign-out', async () => {
    const { did, connections, chatgpt } = standIns();
    const remove = connectionRemover(connections, chatgpt);
    await expect(remove(connection('gemini', 'gemini'))).resolves.toEqual({ confirmed: true });
    expect(did).toEqual(['forgot gemini']);
  });

  it('signs out of ChatGPT first, then forgets the plan, and says what OpenAI said', async () => {
    const { did, connections, chatgpt } = standIns({ confirmed: false });
    const remove = connectionRemover(connections, chatgpt);
    await expect(remove(connection('chatgpt', 'chatgpt'))).resolves.toEqual({ confirmed: false });
    expect(did).toEqual(['signed out', 'forgot chatgpt']);
  });

  it('keeps what OpenAI said when forgetting the plan fails, for the next try', async () => {
    const { did, connections, chatgpt } = standIns({ failures: 1, confirmed: false });
    const remove = connectionRemover(connections, chatgpt);
    await expect(remove(connection('chatgpt', 'chatgpt'))).rejects.toThrow('IndexedDB closed');
    // The second sign-out finds nothing to revoke and is confirmed; the first one's answer stands.
    await expect(remove(connection('chatgpt', 'chatgpt'))).resolves.toEqual({ confirmed: false });
    expect(did).toEqual(['signed out', "couldn't forget chatgpt", 'signed out', 'forgot chatgpt']);
    // Told once: a removal after that starts afresh.
    await expect(remove(connection('chatgpt', 'chatgpt'))).resolves.toEqual({ confirmed: true });
  });
});
