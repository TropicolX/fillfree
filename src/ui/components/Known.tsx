import type { CSSProperties } from 'react';
import styles from './known.module.css';

/**
 * A wait whose end is known (DESIGN.md section 6): one field filling in, by what has really come. It
 * moves only as more does, and its caret goes a little ahead of the fill. What came last is said
 * beside it in words; a screen reader hears them as the bar's own.
 */
export function Known({
  done,
  label,
  saying,
}: {
  /** How much has come, 0 to 1. */
  done: number;
  /** What's being waited for: "Restoring your backup". */
  label: string;
  /** What's come, or coming now, as it's said beside it: "38 applications". */
  saying?: string | undefined;
}) {
  const share = Math.min(1, Math.max(0, done));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      {...(saying === undefined ? {} : { 'aria-valuetext': saying })}
      className={styles['known']}
      style={{ '--done': String(share) } as CSSProperties}
    >
      <i />
    </div>
  );
}
