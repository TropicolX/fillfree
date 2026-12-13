import { createContext, useContext, useEffect, useRef } from 'react';
import type { SiteName } from '../report/report';
import type { Counted, Totals } from './totals';

/*
 * Errors in the day's totals (SPEC 2.9): each counted by its code once as it's shown, and by the
 * site it's shown on where there's one.
 */

/** Where a page's errors are counted: none where a page or a test gives none. */
export const CountedIn = createContext<Pick<Totals, 'count'> | undefined>(undefined);

/**
 * The name an error is counted under: its code, with the site where there's one. A code that
 * isn't in the table is refused, and logged, as the totals keep nothing off their list.
 */
export const errorShown = (code: string, site?: SiteName) =>
  (site === undefined ? `error ${code}` : `error ${code} on ${site}`) as Counted;

/**
 * Counts an error once as it's shown: not again while it stays, as the page draws itself again,
 * or when React runs the effect twice to check it; again once another is shown in its place, or
 * it's gone and shown again.
 */
export function useErrorShown(code: string | undefined, site?: SiteName): void {
  const totals = useContext(CountedIn);
  const counted = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (code === undefined) {
      counted.current = undefined;
      return;
    }
    const name = errorShown(code, site);
    if (counted.current === name) return;
    counted.current = name;
    void totals?.count(name);
  }, [totals, code, site]);
}
