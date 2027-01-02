import type { Pair } from '../../../helper/door';
import type { SecretStore } from '../../secrets/secret-store';
import { keyName } from '../connection';
import { randomToken } from '../pkce';

/** The one connection there is to Claude's desktop app: it's one program on one computer. */
export const DESKTOP_ID = 'desktop';

/**
 * What lets this fillfree, in this browser, ask through the helper, and nobody else. Made once and
 * kept with the other keys until it's turned off, so a file downloaded twice, or installed a week
 * after, still has the key fillfree asks with.
 */
export async function pairOf(
  secrets: Pick<SecretStore, 'get' | 'set'>,
  /** The extension's own address, which its browser puts on everything it sends. */
  origin: string,
): Promise<Pair> {
  const name = keyName(DESKTOP_ID);
  const kept = await secrets.get(name);
  const key = kept ?? `${crypto.randomUUID()}.${randomToken()}`;
  if (kept === undefined) await secrets.set(name, key);
  // The helper remembers by its id which one was turned off, so the id is no secret.
  return { id: key.slice(0, key.indexOf('.')), origin, key };
}
