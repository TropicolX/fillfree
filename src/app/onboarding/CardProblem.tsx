import { ErrorCode } from '../../errors/Failure';
import type { Outcome } from '../ai-sign-in/use-sign-in';
import styles from './ai-step.module.css';

/**
 * An outcome under the card's button, and its code under it. The card says it aloud as it
 * changes, so nothing here is a live region.
 */
export function CardProblem({ problem }: { problem: Outcome }) {
  return (
    <div className={styles['outcome']}>
      <p className={styles['problem']} data-quiet={problem.quiet}>
        {problem.words}
        {problem.link !== undefined && (
          <>
            {' '}
            <a href={problem.link.href} target="_blank" rel="noreferrer">
              {problem.link.label}
            </a>
          </>
        )}
      </p>
      {problem.code !== undefined && <ErrorCode error={{ code: problem.code }} step="ai" />}
    </div>
  );
}
