import { useEffect, useState } from 'react';
import { timeOf } from '../../ui/components/moment';

/** How many of the moments' staggers a run is seen finished for, before its question comes. */
const STAGGERS = 5;

/**
 * How a form's view asks what's left, once a run over it (`busy`) is over (DESIGN 7, "A question
 * gets the panel's room"):
 * - `held`: the run ended only just now, so its question waits half a second while the last rings
 *   grow and the fill is seen finished. Not with reduced motion, where they're simply there.
 * - `asking`: a card asks, so the head folds for it.
 * - `cameBack`: a card has asked since the run, so the rows it folded come back as they were, their
 *   ticks not popping again.
 */
export function useAsking(
  asks: boolean,
  busy: boolean,
): { held: boolean; asking: boolean; cameBack: boolean } {
  const [was, setWas] = useState(busy);
  const [held, setHeld] = useState(false);
  const [cameBack, setCameBack] = useState(false);
  if (was !== busy) {
    setWas(busy);
    setHeld(was && !matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (busy) setCameBack(false);
  }
  // Not on the render a run ends in, before `held` is known.
  const asking = asks && !busy && !held && was === busy;
  if (asking && !cameBack) setCameBack(true);
  useEffect(() => {
    if (!held) return undefined;
    const over = setTimeout(
      () => {
        setHeld(false);
      },
      STAGGERS * timeOf('--moment-stagger', 100),
    );
    return () => {
      clearTimeout(over);
    };
  }, [held]);
  return { held, asking, cameBack };
}
