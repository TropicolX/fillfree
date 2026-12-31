import { type Connection, KEY_KEPT } from '../../ai/connection';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { connectionNameInSentence } from './connection-name';

/** What removing a connection forgets, by whether its kind keeps a key. */
const FORGETS = {
  always: 'fillfree forgets it and deletes its key from this computer.',
  maybe: 'fillfree forgets it, and its key if it has one.',
  never: 'fillfree forgets it.',
} as const;

/**
 * What removing `connection` asks and says: what goes with it, and what fillfree uses afterwards
 * (the first of the rest it can use, as `Connections.default` picks once the choice is cleared).
 */
export function removalWords(
  connection: Connection,
  {
    all,
    inUse,
    signedOut,
  }: {
    all: readonly Connection[];
    inUse: string | undefined;
    /** The ones it can't use, as their key or their sign-in isn't here. */
    signedOut: ReadonlySet<string>;
  },
): {
  title: string;
  body: string;
  after: string;
  action: string;
  doing: string;
  failed: ErrorEntry;
} {
  const next = all.find(({ id }) => id !== connection.id && !signedOut.has(id));
  const after =
    next === undefined
      ? 'With no AI connected, fillfree still fills everything it knows and asks you the rest.'
      : connection.id === inUse
        ? `fillfree will use ${connectionNameInSentence(next)} instead.`
        : '';
  // The ChatGPT plan is signed in to, so it's signed out of, not removed.
  if (connection.kind === 'chatgpt' && !signedOut.has(connection.id)) {
    return {
      title: 'Sign out of ChatGPT?',
      body: 'fillfree signs out of your ChatGPT plan and forgets the sign-in. You can sign in again any time.',
      after,
      action: 'Sign out',
      doing: 'Signing out…',
      // The sign-out itself may have gone through, with forgetting the plan left to do.
      failed: ERRORS.signOutFinished,
    };
  }
  // The key Connect with OpenRouter made is the person's to delete at OpenRouter: fillfree can't.
  const forgets =
    connection.id === FREE_CONNECTION_ID
      ? 'fillfree forgets it and deletes its copy of the key. The key itself stays in your OpenRouter account, named “fillfree”, until you delete it there.'
      : FORGETS[KEY_KEPT[connection.kind]];
  return {
    title: 'Remove this AI?',
    body: `${forgets} You can connect it again any time.`,
    after,
    action: 'Remove',
    doing: 'Removing…',
    failed: ERRORS.aiRemoved,
  };
}
