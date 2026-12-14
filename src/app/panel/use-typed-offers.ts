import { useEffect, useRef, useState } from 'react';
import type { HandSent } from './hand-sent';
import type { TypedAnswer } from './typed-answers';

interface Offered {
  id: string;
  offers: readonly TypedAnswer[];
}

/**
 * What to offer of the answers typed on the page of the application just sent by hand in the tab
 * beside the panel (DESIGN 7, "Answers typed on the page"), read once the panel shows the send.
 * A send they answered, "No thanks" or "Keep them", is settled while the panel is open: going to
 * another tab and back reads the same send again, and nothing of it is offered again, neither
 * what they turned down nor what they left unticked. Another send starts afresh, and an answer
 * about one that's gone is dropped.
 */
export function useTypedOffers(
  read: (tabId: number, id: string) => Promise<readonly TypedAnswer[]>,
  tabId: number | undefined,
  sent: HandSent | undefined,
): {
  offers: readonly TypedAnswer[];
  /** "No thanks": nothing more is offered for this send. */
  drop: () => void;
  /** Its answers were kept: what shows stays, and nothing is offered for it again. */
  settle: (id: string) => void;
} {
  const [offered, setOffered] = useState<Offered>();
  const settled = useRef(new Set<string>());
  const id = sent?.id;
  useEffect(() => {
    if (tabId === undefined || id === undefined) return undefined;
    if (settled.current.has(id)) {
      setOffered({ id, offers: [] });
      return undefined;
    }
    let current = true;
    void read(tabId, id).then((offers) => {
      if (current && !settled.current.has(id)) setOffered({ id, offers });
    });
    return () => {
      current = false;
    };
  }, [read, tabId, id]);
  const here = offered !== undefined && offered.id === id ? offered : undefined;
  return {
    offers: here?.offers ?? [],
    drop: () => {
      if (here === undefined) return;
      settled.current.add(here.id);
      setOffered({ id: here.id, offers: [] });
    },
    settle: (kept) => {
      settled.current.add(kept);
    },
  };
}
