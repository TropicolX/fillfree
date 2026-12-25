import { useState } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { readyOf } from './get-ready';

/**
 * Which cards' "Get ready" is open on a page whose `next` interview's steps show by themselves
 * (DESIGN 7, "What's next leads: Interviews and an application"), and what opens or closes one, or
 * has them start on it: it's theirs from then, and stays as they left it.
 */
export function useReadyOpen(next: KeptInterview | undefined): {
  /** Whether each is open, by its interview's id, where it has been opened or closed this visit. */
  readyOpen: ReadonlyMap<string, boolean>;
  readyChange: (uid: string, open: boolean) => void;
} {
  const [readyOpen, setReadyOpen] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  /** The last one that was next, until they start on its steps. */
  const [byItself, setByItself] = useState<string | undefined>(undefined);
  // Once: finished, or put away, they stay as they are. One that opened so and they haven't started
  // on makes way as a sooner one is found, or added, and opens again if it's next again.
  if (next !== undefined && !readyOpen.has(next.uid)) {
    const { done, of } = readyOf(next);
    setReadyOpen((was) => {
      const changed = new Map(was);
      if (byItself !== undefined) changed.delete(byItself);
      return changed.set(next.uid, done < of);
    });
    setByItself(next.uid);
  }
  return {
    readyOpen,
    readyChange: (uid, open) => {
      setByItself((was) => (was === uid ? undefined : was));
      setReadyOpen((was) => new Map(was).set(uid, open));
    },
  };
}
