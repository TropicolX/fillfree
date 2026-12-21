import { useState } from 'react';
import styles from './figures.module.css';
import { partsOf, ticksBetween, type Tick } from './ticks';

/**
 * Words with counts in them, as a step row's "1 left" or the line under the job's head: each count
 * that changed since they were last drawn, the words round it the same, ticks into place, up from
 * below where it rose and down from above where it fell (DESIGN 7, "A count ticks as an answer
 * lands"). Drawn the first time, or reworded, they're still. The text is the words as given.
 */
export function Figures({ words }: { words: string }) {
  const [was, setWas] = useState(words);
  const [ticks, setTicks] = useState<readonly (Tick | undefined)[]>([]);
  if (was !== words) {
    setWas(words);
    setTicks(ticksBetween(was, words));
  }
  return partsOf(words).map((part, at) =>
    at % 2 === 0 ? (
      part
    ) : (
      // A count drawn afresh when it changes, so its tick plays then.
      <span
        key={`${String(at)} ${part}`}
        className={styles['figure']}
        data-tick={ticks[(at - 1) / 2]}
      >
        {part}
      </span>
    ),
  );
}
