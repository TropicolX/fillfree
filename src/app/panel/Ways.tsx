import type { ReactNode } from 'react';
import styles from './ways.module.css';

/**
 * A head card's ways on, side by side in the same place in each of its states: the white pill, and
 * a quieter one beside it, wrapping in a narrow panel. `depth` is how far in its state is, so it
 * comes in from the side it's on (`glideRows`). `links` where there's no pill among them.
 */
export function Ways({
  depth,
  links = false,
  children,
}: {
  depth?: number;
  links?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`${styles['ways'] ?? ''} ${links ? (styles['links'] ?? '') : ''}`.trim()}
      data-depth={depth}
    >
      {children}
    </div>
  );
}
