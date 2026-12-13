import { useEffect, useRef, useState } from 'react';
import type { HandSent, HandSentsBeside } from './hand-sent';

interface State {
  tabId: number | undefined;
  sent: HandSent | undefined;
}

/**
 * The application just sent by hand in the tab beside the panel (SPEC 4.11), read as the panel
 * looks at the tab (`look` changes with each look) and again whenever what's kept for the tab
 * changes. Another tab, or none, starts afresh; an answer about one that's gone is dropped, and
 * so is one overtaken by a later read.
 */
export function useHandSent(
  sents: HandSentsBeside | undefined,
  tabId: number | undefined,
  look: unknown,
): HandSent | undefined {
  const [state, setState] = useState<State>({ tabId, sent: undefined });
  if (state.tabId !== tabId) setState({ tabId, sent: undefined });
  const reads = useRef(0);
  useEffect(() => {
    if (sents === undefined || tabId === undefined) return undefined;
    let current = true;
    const read = () => {
      reads.current += 1;
      const asked = reads.current;
      sents.shown(tabId).then(
        (sent) => {
          if (current && asked === reads.current) {
            setState((was) => (was.tabId === tabId ? { tabId, sent } : was));
          }
        },
        () => undefined,
      );
    };
    read();
    const stop = sents.watch(tabId, read);
    return () => {
      current = false;
      stop();
    };
  }, [sents, tabId, look]);
  return state.tabId === tabId ? state.sent : undefined;
}
