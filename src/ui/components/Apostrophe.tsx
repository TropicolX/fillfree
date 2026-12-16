import type { ReactNode } from 'react';
import styles from './apostrophe.module.css';

/** An apostrophe, curled or straight: a name may be written with either. */
const APOSTROPHE = /([’'])/u;

/**
 * `text` with each apostrophe set a little apart, for the hero's type. Tracked as tight as the hero
 * is, the display face's apostrophe touches the letter before it ("you’re", "it’s", a name like
 * D’Andre), so each one comes back in a span with room either side.
 */
export function apostrophesApart(text: string): ReactNode {
  const parts = text.split(APOSTROPHE);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span key={`${String(index)}${part}`} className={styles['apostrophe']}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}
