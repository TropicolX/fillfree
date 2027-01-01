import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Saved as SavedMark } from '../../ui/components/Saved';

/*
 * "Saved", where they pressed (DESIGN 7, "A setting says it's saved"): each control Settings keeps
 * as it's changed says so once it's kept, beside its own words. One at a time, at the last thing
 * they changed, until they change another; there's no clock on it. It's read out once, politely,
 * and the mark itself is left out of its control's name.
 */

interface Savings {
  /** The last thing changed, by its name here, and which change it was, once that's kept. */
  last: { of: string; change: number } | undefined;
  /**
   * A change to `of` starts, so the last "Saved" goes. Call what it gives back once it's kept:
   * nothing shows if they've changed something else by then, which has its own.
   */
  changing: (of: string) => () => void;
}

const SavingsContext = createContext<Savings>({
  last: undefined,
  changing: () => () => undefined,
});

/** Holds which of the settings under it says "Saved", and reads it out. */
export function SavedScope({ children }: { children: ReactNode }) {
  const [last, setLast] = useState<Savings['last']>();
  const changes = useRef(0);
  const changing = useCallback((of: string) => {
    const change = ++changes.current;
    setLast(undefined);
    return () => {
      if (changes.current === change) setLast({ of, change });
    };
  }, []);
  const value = useMemo(() => ({ last, changing }), [last, changing]);
  return (
    <SavingsContext.Provider value={value}>
      {children}
      <VisuallyHidden>
        <p role="status">{last === undefined ? '' : 'Saved'}</p>
      </VisuallyHidden>
    </SavingsContext.Provider>
  );
}

/** Says a setting's changes, each as it starts and once it's kept. */
export const useChanging = () => useContext(SavingsContext).changing;

/** "Saved" and its check, where `of` was the last thing changed. */
export function Saved({ of }: { of: string }) {
  const { last } = useContext(SavingsContext);
  if (last?.of !== of) return null;
  return (
    // A new one for each change, so its check pops again for the same setting changed twice.
    <span key={last.change} aria-hidden="true">
      <SavedMark lands />
    </span>
  );
}
