import { useId } from 'react';
import { piecesTold } from '../../questions/gaps';
import { PieceList } from './PieceList';
import styles from './stories.module.css';

/**
 * What a good answer has, beside the question asked (DESIGN 7, "A way in moves, and shows what it
 * makes"): a story's four parts, each ticked as they tell it, so what's missing shows while there's
 * still time to add it. Not said as it ticks, which would talk over them; the box has the same in
 * its hint.
 */
export function ListenFor({
  words,
  cameWith,
}: {
  words: string;
  /** What was in the box already, as a pasted story is. */
  cameWith: string;
}) {
  const heading = useId();
  return (
    <section className={styles['listenFor']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        What interviewers listen for
      </h3>
      <PieceList has={piecesTold(words)} live={piecesTold(cameWith)} />
    </section>
  );
}
