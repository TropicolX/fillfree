import { useEffect, useRef, useState } from 'react';
import { timeOf } from '../../ui/components/moment';

const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Near enough to where it's going to be there. */
const THERE = 0.0005;

/**
 * A share that's told in steps, 0 to 1, drawn as one movement: it closes on each as it comes, and
 * never goes back, nor any faster than from nothing to all of it in `--moment-bring`, so one that's
 * whole from the start is still seen filling. What closes on something slows as it gets there, and
 * to the end, with no more to come, it keeps to a pace. With reduced motion it's where it was told
 * to be.
 */
export function useEased(share: number): number {
  const [shown, setShown] = useState(0);
  const reached = useRef(0);
  useEffect(() => {
    if (share <= reached.current) return;
    const least = timeOf('--moment-bring', 1600);
    const closing = timeOf('--moment-close', 420);
    let before = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const time = Math.max(0, now - before);
      before = now;
      const left = share - reached.current;
      const ending = share === 1 ? time / (4 * least) : 0;
      const step = Math.min(time / least, Math.max(left * (1 - Math.exp(-time / closing)), ending));
      const isThere = lessMotion() || left - step < THERE;
      reached.current = isThere ? share : reached.current + step;
      setShown(reached.current);
      if (!isThere) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [share]);
  return shown;
}
