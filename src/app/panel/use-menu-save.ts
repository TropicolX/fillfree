import { useEffect, useRef, useState } from 'react';
import type { MenuSave, MenuSavesBeside } from './menu-saves';

export interface MenuSaveShown {
  /** How the page menu's last press in the tab beside the panel got on, while it's shown. */
  save: MenuSave | undefined;
  /**
   * Set by `done` until the panel looks again, so what it shows next can take the focus "Skip" or
   * "Done" had, and nothing shown after another look takes it.
   */
  back: boolean;
  /** "Skip" or "Done" on the job it saved: the press is forgotten, and the panel is as it was. */
  done: () => void;
  /** Forgets the press, as another way of saving the job is tried in its place. */
  forget: () => void;
}

/** No "Skip" or "Done" since the last look. */
const NOT_BACK = Symbol('not back');

interface State {
  tabId: number | undefined;
  save: MenuSave | undefined;
  /** The look "Skip" or "Done" was pressed in. */
  backIn: unknown;
}

/**
 * The page menu's last press in the tab beside the panel (SPEC 4.11), read as the panel looks at
 * the tab (`look` changes with each look) and again whenever the press changes. Another tab, or
 * none, starts afresh; an answer about one that's gone is dropped, and so is one overtaken by a
 * later read.
 */
export function useMenuSave(
  presses: MenuSavesBeside | undefined,
  tabId: number | undefined,
  look: unknown,
): MenuSaveShown {
  const [state, setState] = useState<State>({ tabId, save: undefined, backIn: NOT_BACK });
  const shown = state.tabId === tabId ? state : { tabId, save: undefined, backIn: NOT_BACK };
  if (state.tabId !== tabId) setState(shown);
  const reads = useRef(0);
  useEffect(() => {
    if (presses === undefined || tabId === undefined) return undefined;
    let current = true;
    const read = () => {
      reads.current += 1;
      const asked = reads.current;
      presses.shown(tabId).then(
        (save) => {
          if (current && asked === reads.current) {
            setState((was) => (was.tabId === tabId ? { ...was, save } : was));
          }
        },
        () => undefined,
      );
    };
    read();
    const stop = presses.watch(tabId, read);
    return () => {
      current = false;
      stop();
    };
  }, [presses, tabId, look]);
  return {
    save: shown.save,
    back: shown.backIn === look,
    done: () => {
      if (presses === undefined || tabId === undefined) return;
      setState({ tabId, save: undefined, backIn: look });
      void presses.drop(tabId).catch(() => undefined);
    },
    forget: () => {
      if (presses === undefined || tabId === undefined) return;
      setState({ tabId, save: undefined, backIn: NOT_BACK });
      void presses.drop(tabId).catch(() => undefined);
    },
  };
}
