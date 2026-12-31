import type { Page } from '@playwright/test';
import { KEY_KEPT, keyName, type Connection } from '../src/ai/connection';
import { SECRETS_DB_NAME } from '../src/secrets/secret-store';
import { putSetting } from './onboarding-steps';

/** Made up, and in no real key's shape. */
const KEY = 'stand-in-key-not-a-real-one';

/** A session with ChatGPT as its account is kept, made up. */
const SESSION = {
  hostId: 'stand-in-host',
  clientId: 'stand-in-client',
  tokens: {
    clientId: 'stand-in-client',
    accessToken: 'stand-in-access-not-a-real-one',
    refreshToken: 'stand-in-refresh-not-a-real-one',
    idToken: 'stand-in-id-not-a-real-one',
    expiresAt: Date.UTC(2100, 0),
    scopes: [],
  },
};

/** What a connection needs to be in use, by the name it's kept under: its key, its sign-in or nothing. */
function secretOf({ id, kind, keyed }: Connection) {
  if (kind === 'chatgpt')
    return [{ name: 'provider:chatgpt:account', value: JSON.stringify(SESSION) }];
  return KEY_KEPT[kind] === 'always' || keyed === true ? [{ name: keyName(id), value: KEY }] : [];
}

/**
 * Has these AIs connected, in place of any there, without their pages: each as settings keep it,
 * with a made-up key or sign-in where it needs one and has none. Loaded again, a page has them in
 * use.
 */
export async function connectAis(page: Page, connections: readonly Connection[]): Promise<void> {
  await putSetting(page, 'aiConnections', connections);
  await page.evaluate(
    ({ database, secrets }) =>
      new Promise<void>((resolve, reject) => {
        // Dexie's first version of it, made here where nothing has been kept in it yet.
        const opening = indexedDB.open(database, 10);
        opening.onupgradeneeded = () => {
          opening.result.createObjectStore('secrets', { keyPath: 'name' });
        };
        opening.onerror = () => {
          reject(new Error(String(opening.error)));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          const writing = db.transaction('secrets', 'readwrite');
          const kept = writing.objectStore('secrets');
          for (const secret of secrets) {
            const there = kept.getKey(secret.name);
            there.onsuccess = () => {
              if (there.result === undefined) kept.put(secret);
            };
          }
          writing.oncomplete = () => {
            db.close();
            resolve();
          };
          writing.onerror = () => {
            db.close();
            reject(new Error(String(writing.error)));
          };
        };
      }),
    { database: SECRETS_DB_NAME, secrets: connections.flatMap(secretOf) },
  );
}
