import { pastedKey } from '../../ai/change-key';
import type { Connection } from '../../ai/connection';

/**
 * What a signed-out connection's row says it needs, and its button: the key pasted again where the
 * person pasted one, or the sign-in done again.
 */
export const signedOutWords = (connection: Connection): { needs: string; action: string } =>
  pastedKey(connection) === 'never'
    ? { needs: 'Sign in again and fillfree can use it.', action: 'Sign in again' }
    : { needs: 'Paste its key again and fillfree can use it.', action: 'Paste its key' };
