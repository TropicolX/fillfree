import type { CSSProperties } from 'react';
import { Skeleton } from '../../ui/components/Skeleton';
import { FIRST_QUESTION } from '../../writing/first-line';
import styles from './ask-sheet.module.css';

/** How long each line of the answer is drawn. */
const LINES = ['90%', '76%', '84%', '48%'];

/** Its answer: none yet, being written by their AI, or here. */
export type Asked =
  { is: 'waiting' } | { is: 'writing' } | { is: 'here'; wrote: string; isNew: boolean };

/**
 * An employer's question on setup's desk, in front of their own paper: what an AI is for. Its answer
 * is lines that hold still till their AI writes one, from their own resume, in the colour of its
 * unread words. A picture, hidden with the desk from screen readers, and white in both themes as
 * paper is.
 */
export const AskSheet = ({
  asked = { is: 'waiting' },
  className,
}: {
  asked?: Asked;
  className?: string | undefined;
}) => (
  <div
    className={`${styles['sheet'] ?? ''} ${className ?? ''}`.trim()}
    data-theme="light"
    data-is={asked.is}
    aria-hidden="true"
  >
    <p className={styles['who']}>Brightwater asks</p>
    <p className={styles['question']}>{FIRST_QUESTION}</p>
    {asked.is === 'here' ? (
      <>
        <p className={styles['wrote']} data-new={asked.isNew || undefined}>
          {asked.wrote.split(' ').map((word, n) => (
            <span key={n} style={{ '--n': String(n) } as CSSProperties}>
              {word}{' '}
            </span>
          ))}
        </p>
        <p className={styles['from']}>Written from your resume</p>
      </>
    ) : (
      <div className={styles['answer']}>
        {LINES.map((width) => (
          <span key={width} style={{ width }}>
            <Skeleton shape={styles['line']} />
          </span>
        ))}
      </div>
    )}
  </div>
);
