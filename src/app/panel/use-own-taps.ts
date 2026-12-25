import { useEffect, useState } from 'react';
import { isFromTaps, tappedIn } from '../../writing/from-taps';
import type { Draft, OwnTaps } from './seen';

/**
 * The taps on a question's own card (DESIGN 6, "Taps on a question's own card"): whether the card
 * shows them now, which are tapped, and what they typed under them, kept while the answer written
 * from both is in the box, for "Change what I tapped" to bring back. `asks` says whether the card
 * is one that offers them: not where an answer or a draft of theirs is in the box already.
 */
export function useOwnTaps({
  own,
  asks,
  draft,
  words,
  onRead,
}: {
  own: OwnTaps | undefined;
  asks: boolean;
  draft: Draft | undefined;
  /** What's in the box. */
  words: string;
  /** Has their AI read the question, as an optional one's card shows. */
  onRead: (() => void) | undefined;
}) {
  const [tapped, setTapped] = useState<ReadonlySet<string>>(
    () => new Set(own?.is === 'read' && draft !== undefined ? tappedIn(draft.from, own) : []),
  );
  const [typed, setTyped] = useState('');
  // Taps that come once they've begun to type stay off the card: what they're writing in would
  // move under them, for a way in they've gone past.
  const read = own?.is === 'read' ? own : undefined;
  const [came, setCame] = useState<'with the card' | 'after it' | 'too late' | undefined>(
    read === undefined ? undefined : 'with the card',
  );
  if (read !== undefined && came === undefined) {
    setCame(words.trim() === '' ? 'after it' : 'too late');
  }
  const [waited] = useState(own?.is === 'unread' || own?.is === 'reading');
  const unread = asks && own?.is === 'unread';
  useEffect(() => {
    if (unread) onRead?.();
  }, [unread, onRead]);

  const from = draft !== undefined && isFromTaps(draft.from);
  const writing = from && (draft.state === 'waiting' || draft.state === 'writing');
  const failed = from && draft.state === 'failed';
  const offered =
    asks && came !== 'too late' && (draft === undefined || writing || failed) ? read : undefined;
  return {
    /** The taps the card shows, where it does: until the answer written from them is there. */
    offered,
    late: came === 'after it',
    /** Those tapped, in the order the card has them. */
    chosen: offered === undefined ? [] : tappedOf(offered, tapped),
    tapped,
    tap: (tap: string, on: boolean) => {
      setTapped((before) => {
        const next = new Set(before);
        if (on) next.add(tap);
        else next.delete(tap);
        return next;
      });
    },
    /** What they typed under the taps as the answer was asked for. */
    typed,
    keepTyped: setTyped,
    /** Whether an answer from the taps is being written, wasn't, or is in the box. */
    writing,
    failed,
    written: from && !writing && !failed,
    /** Whether the question is being read still, with nothing typed yet. */
    reading:
      asks &&
      draft === undefined &&
      words.trim() === '' &&
      (own?.is === 'unread' || own?.is === 'reading'),
    /** Whether the card came before the question was read: its line for that keeps its room. */
    waited,
  };
}

const tappedOf = (
  { onResume, others }: { onResume: readonly string[]; others: readonly string[] },
  tapped: ReadonlySet<string>,
) => [...onResume, ...others].filter((tap) => tapped.has(tap));
