import type { BankEntry } from '../../bank/entry';
import { fromOpenEntries, type DraftChange } from '../../writing/draft-change';
import { voiceFor } from '../../writing/voice';
import type { Desk } from './desk';
import type { PanelServices } from './seen';

/**
 * How they write now, as each request that writes in their voice reads it afresh (SPEC 4.14): from
 * the profile in use, the bank as it is now, and their changes to drafts.
 */
export function voicing(desk: Pick<Desk, 'held'>, changes?: PanelServices['changes']) {
  /**
   * Their changes to drafts under the profile in use, newest first, only from an entry still in
   * the bank and not private now (SPEC 4.14): a deleted or private one's are never sent, nor
   * counted in how they write. None where they can't be read.
   */
  const changesNow = async (entries: readonly BankEntry[]): Promise<readonly DraftChange[]> => {
    const kept =
      (await changes?.under(desk.held?.profile?.id ?? null).catch(() => undefined)) ?? [];
    return fromOpenEntries(kept, entries);
  };

  /**
   * How they write now, from their writing as the bank and the profile in use have it (the
   * resume's bullets for its spelling, and what they made of drafts they changed), with their
   * changes for examples. Nothing of either where the bank can't be read.
   */
  const voiceNow = async (entries: readonly BankEntry[] | undefined) => {
    const theirs = entries === undefined ? [] : await changesNow(entries);
    const found = voiceFor(
      desk.held?.profile,
      entries ?? [],
      theirs.map(({ filled }) => filled),
    );
    return { theirs, found };
  };

  return { changesNow, voiceNow };
}
