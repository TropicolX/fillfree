import { useEffect, useState } from 'react';
import type { HandSent } from './hand-sent';
import type { TypedAnswer } from './typed-answers';

interface Offered {
  id: string;
  offers: readonly TypedAnswer[];
}

/**
 * What to offer of the answers typed on the page of the application just sent by hand in the tab
 * beside the panel (DESIGN 7, "Answers typed on the page"), read once a send. "No thanks" leaves
 * nothing to offer for that send, whatever the panel looks at meanwhile; another send starts
 * afresh, and an answer about one that's gone is dropped.
 */
export function useTypedOffers(
  read: (tabId: number, id: string) => Promise<readonly TypedAnswer[]>,
  tabId: number | undefined,
  sent: HandSent | undefined,
): { offers: readonly TypedAnswer[]; drop: () => void } {
  const [offered, setOffered] = useState<Offered>();
  const id = sent?.id;
  useEffect(() => {
    if (tabId === undefined || id === undefined) return undefined;
    let current = true;
    void read(tabId, id).then((offers) => {
      if (current) setOffered({ id, offers });
    });
    return () => {
      current = false;
    };
  }, [read, tabId, id]);
  const here = offered !== undefined && offered.id === id ? offered : undefined;
  return {
    offers: here?.offers ?? [],
    drop: () => {
      if (here !== undefined) setOffered({ id: here.id, offers: [] });
    },
  };
}
