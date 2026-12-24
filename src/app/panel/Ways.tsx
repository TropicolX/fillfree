import type { ReactNode } from 'react';
import styles from './ways.module.css';

/**
 * A head card's ways on, side by side in the same place in each of its states: the white pill, and
 * a quieter one beside it, wrapping in a narrow panel. `depth` is how far in its state is, so it
 * comes in from the side it's on (`glideRows`).
 */
export function Ways({ depth, children }: { depth?: number; children: ReactNode }) {
  return (
    <div className={styles['ways']} data-depth={depth}>
      {children}
    </div>
  );
}
