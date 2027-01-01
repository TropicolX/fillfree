import type { CSSProperties } from 'react';
import { Skeleton } from '../../ui/components/Skeleton';
import styles from './ask-sheet.module.css';

/** How long each line of the answer is drawn. */
const LINES = ['90%', '76%', '84%', '48%'];

/**
 * An employer's question on setup's desk, in front of their own paper: what an AI is for. Its
 * answer is lines that hold still, as nothing's being written yet. A picture, hidden with the desk
 * from screen readers, and white in both themes as paper is.
 */
export const AskSheet = ({ className }: { className?: string | undefined }) => (
  <div
    className={`${styles['sheet'] ?? ''} ${className ?? ''}`.trim()}
    data-theme="light"
    aria-hidden="true"
  >
    <p className={styles['who']}>Brightwater asks</p>
    <p className={styles['question']}>Why do you want to work here?</p>
    <div className={styles['answer']}>
      {LINES.map((width) => (
        <span key={width} style={{ width } as CSSProperties}>
          <Skeleton shape={styles['line']} />
        </span>
      ))}
    </div>
  </div>
);
