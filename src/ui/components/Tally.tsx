import { useEffect, useState } from 'react';
import { figure } from '../../lib/written-in';
import { timeOf } from './moment';
import styles from './tally.module.css';

const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A change being shown: from what it was to what it is, the `n`th, so the next starts afresh. */
interface Change {
  from: number;
  to: number;
  n: number;
}

/**
 * A count that moves as it changes while it's shown (DESIGN 7, "Progress moves where it's seen"):
 * one more or one fewer slides, the old figure out and the new one in, up for more and down for
 * fewer, over a card's travel (`--duration-slow`, `--ease-in-out`), so a move's numbers set off and
 * land with the card. More than one at once counts through from the old number
 * (`--moment-count-quick`). As it's first drawn, and with less motion, it's simply there. Its text
 * is the count as it ends, so what reads it, a screen reader or a heading's name, never hears the
 * old one or one on the way: those are drawn, not written.
 */
export function Tally({ count }: { count: number }) {
  const [shown, setShown] = useState(count);
  const [change, setChange] = useState<Change>();
  const [passing, setPassing] = useState<number>();
  const through =
    change !== undefined && Math.abs(change.to - change.from) > 1 ? change : undefined;
  // Changed since it was last drawn: kept as state, as the change is drawn from it. A count
  // through cut short goes on from the figure it had reached, not the one it was going to.
  if (count !== shown) {
    const from = through === undefined ? shown : (passing ?? through.from);
    setShown(count);
    setPassing(undefined);
    setChange(
      lessMotion() || from === count ? undefined : { from, to: count, n: (change?.n ?? 0) + 1 },
    );
  }
  useEffect(() => {
    if (through === undefined) return;
    const { from, to } = through;
    const duration = timeOf('--moment-count-quick', 500);
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      if (progress < 1) {
        setPassing(Math.round(from + (to - from) * (1 - (1 - progress) ** 3)));
        frame = requestAnimationFrame(tick);
      } else {
        setPassing(undefined);
        setChange(undefined);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [through]);

  if (change === undefined) return <span className={styles['tally']}>{figure(count)}</span>;
  if (through !== undefined)
    return (
      <span className={styles['tally']} data-passing={figure(passing ?? through.from)}>
        <span className={styles['now']}>{figure(through.to)}</span>
      </span>
    );
  return (
    <span
      key={change.n}
      className={styles['tally']}
      data-way={change.to > change.from ? 'up' : 'down'}
      data-was={figure(change.from)}
      // Done as the new figure's slide ends; the old one's, on this span, ends with it.
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) setChange(undefined);
      }}
    >
      <span className={styles['now']}>{figure(change.to)}</span>
    </span>
  );
}
