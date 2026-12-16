import type { ReactNode } from 'react';
import styles from './whole.module.css';

/**
 * A word joined by hyphens ("sign-ins", "AGPL-3.0-or-later"), kept on one line. A line can break
 * after a hyphen, and "sign-" over "ins" reads as a word of its own. The fonts have no
 * non-breaking hyphen to write in its place.
 */
export function Whole({ children }: { children: ReactNode }) {
  return <span className={styles['whole']}>{children}</span>;
}

/** A word of letters joined by hyphens: "sign-in", "built-in", "follow-up". */
const JOINED = /([A-Za-z]+(?:-[A-Za-z]+)+)/u;

/** `text` with each word of letters joined by hyphens kept whole (`Whole`). */
export function keptWhole(text: string): ReactNode {
  const parts = text.split(JOINED);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? <Whole key={`${String(index)}${part}`}>{part}</Whole> : part,
  );
}
