import { invariant } from '../lib/invariant';
import type { Connection } from './connection';
import { testConnection, type Connections, type Trial } from './connections';
import { ProviderError, toProviderError, type ProviderErrorKind } from './errors';
import type { Provider } from './provider';

/** Failures of the sign-in itself, or a stop: there's nothing to keep. */
const ENDS_SIGN_IN: ReadonlySet<ProviderErrorKind> = new Set(['auth', 'cancelled']);

/** Failures no other model there would get past: the allowance, the network. */
const ENDS_TRYING: ReadonlySet<ProviderErrorKind> = new Set(['quota', 'network']);

/** A few tries find a model that answers, without wearing on the plan or the day's free requests. */
const MOST_TRIED = 3;

/** What connecting an AI that's signed in to came to. */
export interface Made {
  connection: Connection;
  /** What it wrote as it was tried, where `trial` asked for something and kept the answer. */
  wrote?: string | undefined;
  /**
   * Why no model answered, though they're signed in: each was busy, the allowance is used up, the
   * network went. The connection's kept all the same, as there's nothing for them to do again.
   */
  waits?: ProviderError;
}

/**
 * Tries the models an account offers, in order, with one small request each, up to three, and keeps
 * the first that answers. Where none does, the first there is stays for when one can, and `waits`
 * says why. A refused sign-in, or a stop, keeps nothing and is thrown.
 */
export async function firstToAnswer(
  candidates: readonly Connection[],
  {
    providerOf,
    save,
    signal,
    trial,
  }: {
    providerOf: (connection: Connection) => Promise<Provider>;
    save: (connection: Connection) => ReturnType<Connections['save']>;
    signal?: AbortSignal | undefined;
    trial?: Trial | undefined;
  },
): Promise<Made> {
  let kept: Connection | undefined;
  let waits: ProviderError | undefined;
  for (const connection of candidates.slice(0, MOST_TRIED)) {
    let wrote: string | undefined;
    try {
      wrote = await testConnection(await providerOf(connection), signal, trial);
    } catch (error) {
      waits = toProviderError(error, signal);
      if (ENDS_SIGN_IN.has(waits.kind)) throw waits;
      // One that's gone is no use later either, unless every one of them is.
      if (waits.kind !== 'model-not-found') kept ??= connection;
      if (ENDS_TRYING.has(waits.kind)) break;
      continue;
    }
    // Stopped as it answered: nothing's kept of a try they've turned away from.
    if (signal?.aborted) throw new ProviderError('cancelled', 'Stopped by the user');
    await save(connection);
    return { connection, wrote };
  }
  const first = kept ?? candidates[0];
  invariant(first !== undefined && waits !== undefined, 'A model was there to be tried.');
  await save(first);
  return { connection: first, waits };
}
