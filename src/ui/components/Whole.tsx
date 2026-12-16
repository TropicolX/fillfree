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

/**
 * A name in an address joined by hyphens: "practice-studio", "alex-rivera-example". Up to 24
 * characters, which fit the side panel's narrowest line with room to spare; a longer one is left
 * to break at its hyphens, as it may be wider than a line.
 */
const NAME = /([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)/u;
const LONGEST_KEPT = 24;

/**
 * An address or a site's name ("careers.practice-studio.example"), each name in it joined by
 * hyphens kept whole (`Whole`). Where its box breaks a word anywhere it must (`overflow-wrap:
 * anywhere`), an address too long for the line then breaks just before such a name.
 */
export function Address({ children }: { children: string }) {
  const parts = children.split(NAME);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 && part.length <= LONGEST_KEPT ? (
          <Whole key={`${String(index)}${part}`}>{part}</Whole>
        ) : (
          part
        ),
      )}
    </>
  );
}
