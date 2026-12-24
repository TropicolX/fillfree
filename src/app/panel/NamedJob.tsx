import { STRONG_FIT } from '../../jobs/fit/fit';
import { FitScore } from '../../ui/components/Progress';
import styles from './saving.module.css';

/**
 * A job they've saved, by name, where the panel has no form to name it: its title, what's known of
 * it under that, and its fit score at the end where it has one.
 */
export function NamedJob({
  id,
  title,
  lines,
  score,
}: {
  /** The title's ID, for what it heads to be named by it. */
  id: string;
  title: string;
  /** Its company, its place, its pay: a line each, in the muted small type. */
  lines: readonly string[];
  score?: number | undefined;
}) {
  return (
    <div className={styles['named']}>
      <div className={styles['job']}>
        <h2 id={id} className={styles['title']}>
          {title}
        </h2>
        {lines.map((line) => (
          <p key={line} className={styles['meta']}>
            {line}
          </p>
        ))}
      </div>
      {score !== undefined && <FitScore score={score} strong={score >= STRONG_FIT} />}
    </div>
  );
}
