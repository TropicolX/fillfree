import { pastedKey } from '../../ai/change-key';
import { canChangeModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import { describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { NotKeptError } from '../../ai/not-kept';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { providerName, type ProviderRef } from '../../ai/providers';
import { SiteAccessDenied } from '../../ai/sites';
import { AI_ERRORS, type AiErrorEntry, type AiNames } from '../../errors/ai';
import { ERRORS } from '../../errors/errors';

/** Where a local server or an endpoint is, for words that name it: "localhost:11434". */
function hostOf({ baseUrl }: Connection): string | undefined {
  if (baseUrl === undefined) return undefined;
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

/** A connection as the AI layer's messages name it: its kind, the person's label, where it is. */
export function refOf(connection: Connection): ProviderRef {
  const host = hostOf(connection);
  return {
    kind: connection.kind,
    ...(connection.label === undefined ? {} : { label: connection.label }),
    ...(host === undefined ? {} : { host }),
  };
}

/**
 * Where in settings a failure is said: on a connection's row, where "Change" is beside its model;
 * in "Change model" with its list showing; in "Change model" when the list itself couldn't be
 * got, so there's nothing to choose from yet; or in "Change key", where a key was just pasted.
 */
export type Where = 'row' | 'choosing' | 'listing' | 'pasting';

/**
 * What to do about a model that's gone or a request the provider can't take, said for where the
 * person is. The AI layer's own words send them "to settings" to pick another, which is where
 * they are.
 */
const ANOTHER: Readonly<
  Record<'model-not-found' | 'bad-request', Readonly<Record<Where, string>>>
> = {
  'model-not-found': {
    row: 'Choose another with “Change”, beside the model.',
    choosing: 'Choose another one.',
    listing: 'Try again in a moment.',
    // The key was tried on the model the connection uses, so nothing is known about the key yet.
    pasting: 'Choose another model with “Change” first, then try the key again.',
  },
  'bad-request': {
    row: 'Try again, or choose another model with “Change”.',
    choosing: 'Try again, or choose another one.',
    listing: 'Try again in a moment.',
    pasting: 'Try again, or choose another model with “Change” first.',
  },
};

/**
 * What to do about a key the provider refused, where the key was pasted: said for where the
 * person is, since the AI layer's own words say to paste it again "in settings".
 */
const PASTE_AGAIN: Readonly<Record<Where, string>> = {
  row: 'Check that the whole key was copied, then paste it again with “Change key”.',
  choosing: 'Paste the key again with “Change key”, on its row.',
  listing: 'Paste the key again with “Change key”, on its row.',
  pasting: 'Check that the whole key was copied, then paste it again.',
};

/** And where it was signed in for, by "Connect with OpenRouter": there's no key to paste. */
const CONNECT_AGAIN = 'Remove it, then connect OpenRouter again with “Connect another AI”.';

/** A failure as settings says it: its words, and its code where it's an error. */
export interface Failed {
  words: string;
  code?: string;
}

/** One of the AI's failures said whole, what happened then what to do, with its code. */
const said = (entry: AiErrorEntry, names: AiNames): Failed => ({
  words: `${entry.title(names)}. ${entry.body(names)}`,
  code: entry.code,
});

/**
 * What one small request that failed says in settings: what happened, then what to do, with its
 * code. One that ran out of its minute (`late`) says that, not what a long request's "took too
 * long" would: nothing long was asked. `where` has no default: each caller says where it is, so
 * one place's advice is never shown in another.
 */
export function failureWords(
  error: unknown,
  connection: Connection,
  late: boolean,
  where: Where,
): Failed {
  const ref = refOf(connection);
  const name = providerName(ref);
  const names = (sites = name): AiNames => ({ name, where: name, wait: 'a minute', sites });
  // Before anything was sent: the browser asked for the provider's site, and the answer was no.
  // Said first, since the minute may have run out while its question was open.
  if (error instanceof SiteAccessDenied) {
    const hosts = error.sites.map((site) => site.replace(/^https?:\/\//, '').replace(/\/\*$/, ''));
    return said(AI_ERRORS.siteNotAllowed, names(hosts.join(' and ')));
  }
  // It answered, and this computer couldn't keep what was changed.
  if (error instanceof NotKeptError) return ERRORS.aiUnkept;
  if (late) return said(AI_ERRORS.noAnswerInAMinute, names());
  const failure = toProviderError(error);
  const { title, body, code } = describeError(failure, ref);
  const failed = (words: string): Failed => (code === undefined ? { words } : { words, code });
  // A connection with one model has no "Change" on its row, and nothing else to choose: its row
  // says what a list that couldn't be got says.
  const place: Where = where === 'row' && !canChangeModel(connection) ? 'listing' : where;
  if (failure.kind === 'model-not-found' || failure.kind === 'bad-request') {
    return failed(`${title}. ${ANOTHER[failure.kind][place]}`);
  }
  // A refused key. The ChatGPT plan's is a sign-in that ended, which the AI layer says already.
  if (failure.kind === 'auth' && connection.kind !== 'chatgpt') {
    if (pastedKey(connection) !== 'never') return failed(`${title}. ${PASTE_AGAIN[where]}`);
    if (connection.id === FREE_CONNECTION_ID) return failed(`${title}. ${CONNECT_AGAIN}`);
  }
  return failed(`${title}. ${body}`);
}
