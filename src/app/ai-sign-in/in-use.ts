import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import { logger } from '../../lib/logger';

/**
 * Whether one just connected is what fillfree uses from here on: picked for that, unless it can't
 * answer yet, or it's Chrome's own, which only does the small tasks.
 */
export const takesOver = ({ connection, waits }: Made): boolean =>
  waits === undefined && connection.kind !== 'chrome-ai';

/** Makes one just connected the one fillfree uses, where it can be. It's connected all the same. */
export async function putInUse(
  connections: Pick<Connections, 'makeDefault'>,
  made: Made,
): Promise<void> {
  if (!takesOver(made)) return;
  await connections.makeDefault(made.connection.id).catch((error: unknown) => {
    logger.warn('Your AI: the one just connected couldn’t be made the one in use', error);
  });
}
