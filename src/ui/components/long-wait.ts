import { useEffect, useState } from 'react';

/** How long a wait goes on before it's said (DESIGN 5.4). */
const SAID_AFTER = 300;

/**
 * Whether a wait has gone on long enough to be said, as "Saving…" is. Most are over in a frame or
 * two, and words that come and go in that time can't be read: they only flicker, and what's under
 * them jumps.
 */
export function useLongWait(waiting: boolean): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => {
      setLong(true);
    }, SAID_AFTER);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [waiting]);
  return waiting && long;
}
