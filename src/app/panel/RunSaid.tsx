import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Highlighter } from '../../ui/components/Brand';
import { Stamp } from '../../ui/components/Stamp';
import type { Finish } from './run-words';
import styles from './run-said.module.css';
import { Figures } from '../../ui/components/Figures';

/**
 * A run's status line, in a sentence or two, and at a finish (DESIGN 7, "The finish") the brand's
 * card: the display line with its last word on the highlighter over what's the person's now, and
 * practice done's stamp landing in its corner. The one status element throughout, so each change
 * is heard: at a finish it says the finish whole, as the display line is for the eye.
 */
export function RunSaid({
  said,
  marked,
  className,
  heard = false,
  children,
}: {
  said: string | Finish;
  /** The part of the line on the highlighter, where it has one (`markedOf`). */
  marked?: string | undefined;
  className?: string;
  /** Only heard: while a card asks, the folded head shows how far the form is. */
  heard?: boolean;
  /** At a finish, what goes on the card under its words: the week (`FinishWeek`). */
  children?: ReactNode;
}) {
  const finish = typeof said === 'string' ? undefined : said;
  return (
    <div
      className={heard ? styles['heard'] : styles['said']}
      data-heard={heard ? '' : undefined}
      data-finish={finish === undefined ? undefined : ''}
      data-surface={finish === undefined ? undefined : 'brand'}
    >
      {finish !== undefined && <Stamp className={styles['stamp']} />}
      {finish !== undefined && (
        <p className={styles['shown']} aria-hidden="true">
          {finish.shown.words}
          <Highlighter size="title">{finish.shown.marked}</Highlighter>
        </p>
      )}
      <p role="status" className={finish === undefined ? className : styles['next']}>
        {finish === undefined ? (
          withMark(said as string, marked)
        ) : (
          <>
            <VisuallyHidden>{finish.done} </VisuallyHidden>
            {finish.next}
          </>
        )}
      </p>
      {finish !== undefined && children}
    </div>
  );
}

/**
 * The line, with its one number on the highlighter where it has one. Without one, its counts tick
 * as an answer lands (DESIGN 7, "A count ticks as an answer lands").
 */
function withMark(said: string, marked: string | undefined): ReactNode {
  const at = marked === undefined ? -1 : said.indexOf(marked);
  if (marked === undefined || at < 0) return <Figures words={said} />;
  return (
    <>
      {said.slice(0, at)}
      <span className={styles['mark']}>{marked}</span>
      {said.slice(at + marked.length)}
    </>
  );
}
