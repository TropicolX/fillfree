import { useState, type ReactNode, type RefObject } from 'react';
import { Stamp } from '../../ui/components/Stamp';
import styles from './answer-once.module.css';
import { Stat, Stats } from './Stats';

/**
 * "Answer once" finished (DESIGN 6): "That's all of them." and, under it, what was saved, how
 * much of it they'd rather not say, and what's left for a form to ask. On the visit that finishes
 * the step the stamp lands beside it and the numbers roll up, after the card's last answer has
 * gone where there was one; on a later visit, an edit page's end, they stand and there's no stamp.
 */
export function AnswersDone({
  heading,
  saved,
  kept,
  left,
  finishedHere,
  landing,
  children,
}: {
  heading: RefObject<HTMLHeadingElement | null>;
  /** The answers saved, those that prefer not to say among them. */
  saved: number;
  /** The answers saved that prefer not to say. */
  kept: number;
  /** The questions left for a form to ask. */
  left: number;
  /** Whether the step finished on this visit. */
  finishedHere: boolean;
  /** Whether an answer is landing as this shows, so its moment comes after that one's. */
  landing: boolean;
  /** The way on. */
  children: ReactNode;
}) {
  // Taken as it shows: the landing ends while the numbers still roll, and they mustn't restart.
  const [after] = useState(landing);
  return (
    <>
      <div className={styles['finished']}>
        <div className={styles['done']}>
          <h2 id="the-question" ref={heading} tabIndex={-1} className={styles['question']}>
            That’s all of them.
          </h2>
          {finishedHere && <Stamp className={styles['doneStamp']} startAt={after ? 8 : 1} />}
        </div>
        <Stats className={styles['doneStats']}>
          <Stat
            count={saved}
            words={(count) => (count === 1 ? 'answer saved' : 'answers saved')}
            startAt={after ? 8 : 1}
            play={finishedHere}
          />
          {kept > 0 && (
            <Stat
              count={kept}
              words={() => 'kept private'}
              startAt={after ? 9 : 2}
              play={finishedHere}
            />
          )}
          {left > 0 && (
            <Stat
              count={left}
              words={() => 'left for a form to ask'}
              startAt={after ? 10 : 3}
              play={finishedHere}
            />
          )}
        </Stats>
      </div>
      {children}
    </>
  );
}
