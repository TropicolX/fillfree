import type { ReactNode } from 'react';
import { Stamp } from '../../ui/components/Stamp';
import type { Finish } from './run-words';
import styles from './run-said.module.css';

/**
 * A run's status line, in a sentence or two, and at a finish (DESIGN 7, "The finish") what was
 * done in bold over what's the person's now, with practice done's stamp landing beside it. The
 * one status element throughout, so each change is heard.
 */
export function RunSaid({
  said,
  marked,
  className,
}: {
  said: string | Finish;
  /** The part of the line on the highlighter, where it has one (`markedOf`). */
  marked?: string | undefined;
  className?: string;
}) {
  return (
    <div className={styles['said']}>
      {typeof said !== 'string' && <Stamp className={styles['stamp']} />}
      <p role="status" className={className}>
        {typeof said === 'string' ? (
          withMark(said, marked)
        ) : (
          <>
            <strong className={styles['done']}>{said.done}</strong> {said.next}
          </>
        )}
      </p>
    </div>
  );
}

/** The line, with its one number on the highlighter where it has one. */
function withMark(said: string, marked: string | undefined): ReactNode {
  const at = marked === undefined ? -1 : said.indexOf(marked);
  if (marked === undefined || at < 0) return said;
  return (
    <>
      {said.slice(0, at)}
      <span className={styles['mark']}>{marked}</span>
      {said.slice(at + marked.length)}
    </>
  );
}
