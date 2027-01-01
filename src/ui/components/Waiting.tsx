import { Filling } from './Brand';
import { useLongWait } from './long-wait';
import styles from './waiting.module.css';

/**
 * A wait that isn't a page's or a button's: the mark filling in, and what's being waited for, as
 * "Reading the next question" (DESIGN.md section 6, "Waiting"). It's shown, and said, once it's
 * gone on 300ms (`useLongWait`): its line is kept from the start, so nothing under it moves. Shown
 * for as long as the wait lasts, and no longer.
 */
export function Waiting({ children }: { children: string }) {
  const long = useLongWait(true);
  return (
    <p role="status" className={styles['waiting']}>
      {long && <WaitWords>{children}</WaitWords>}
    </p>
  );
}

/** The same in a line of the place's own, which goes on to say what came of it. */
export function WaitWords({ children }: { children: string }) {
  return (
    <span className={styles['words']}>
      <span className={styles['mark']}>
        <Filling />
      </span>
      <span>{children}</span>
    </span>
  );
}
