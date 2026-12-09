import { useEffect, useState, type ReactNode } from 'react';
import styles from './count-up.module.css';
import { timeOf, type Stagger } from './moment';

const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A number rolling up from zero, `startAt` staggers after it appears (SPEC 4.1's moments, over
 * `--moment-count`), or there at once when it shouldn't move: with less motion, without `play`,
 * as when what it counts finished on an earlier visit, or for a count of 0 or 1, which has nothing
 * to count through and whose noun reads wrong under a number on its way ("0 degree"). Its digits
 * keep one width, so the line around it holds still as it rolls. With `noun`, the word after it
 * is said for the number it shows, each step of the way: "1 role", then "2 roles". Words set apart
 * from it, as under practice done's numbers, follow it the same way through `children`, which is
 * given the number shown and the number drawn.
 */
export function CountUp({
  to,
  play,
  startAt,
  noun,
  children,
  quick = false,
}: {
  to: number;
  play: boolean;
  startAt: Stagger;
  noun?: (count: number) => string;
  children?: (shown: number, number: ReactNode) => ReactNode;
  /** Rolls over `--moment-count-quick`, to finish with something landing beside it. */
  quick?: boolean;
}) {
  const moving = play && to > 1 && !lessMotion();
  const [shown, setShown] = useState(moving ? 0 : to);
  useEffect(() => {
    if (!moving) return;
    const duration = quick ? timeOf('--moment-count-quick', 500) : timeOf('--moment-count', 900);
    const start = performance.now() + startAt * timeOf('--moment-stagger', 100);
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      setShown(Math.round(to * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [moving, to, startAt, quick]);
  const number = <b className={styles['count']}>{shown}</b>;
  if (children !== undefined) return children(shown, number);
  return noun === undefined ? (
    number
  ) : (
    <>
      {number} {noun(shown)}
    </>
  );
}
