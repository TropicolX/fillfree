import type { MouseEvent, ReactNode } from 'react';
import { pageNumbers } from '../../lib/pages';
import { figure } from '../../lib/written-in';
import styles from './pages.module.css';

/*
 * The pages of a long list (DESIGN 7, "The jobs in pages"): each a link, so back goes to the page
 * before and one can be opened in a tab of its own, with a way to the one before and the one after.
 * At an end the way past it keeps its room, so the others stay under the pointer.
 */

/** Whether a press on a link opens it here, not in another tab or window, or as a download. */
const opensHere = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent) =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey;

/** A chevron, pointing back or on. */
const Chevron = ({ back = false }: { back?: boolean }) => (
  <svg className={styles['chevron']} viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
    <path
      d={back ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function Pages({
  page,
  pages,
  addressOf,
  onTurn,
}: {
  /** The page they're on, from 1. */
  page: number;
  pages: number;
  addressOf: (page: number) => string;
  /** Says a press is turning to a page here, before its address is opened. */
  onTurn: (page: number) => void;
}) {
  const link = (to: number, look: string | undefined, children: ReactNode) => (
    <a
      href={addressOf(to)}
      className={`${styles['link'] ?? ''} ${look ?? ''}`.trim()}
      data-own-focus
      aria-current={to === page ? 'page' : undefined}
      onClick={(event) => {
        if (to !== page && opensHere(event)) onTurn(to);
      }}
    >
      {children}
    </a>
  );
  /** The way to the page before or after, its room kept where there's none. */
  const way = (to: number, look: string | undefined, children: ReactNode) =>
    to >= 1 && to <= pages ? (
      <li>{link(to, look, children)}</li>
    ) : (
      <li className={styles['none']} aria-hidden="true">
        <span className={`${styles['link'] ?? ''} ${look ?? ''}`.trim()}>{children}</span>
      </li>
    );
  return (
    <nav aria-label="Pages">
      <ol className={styles['row']}>
        {way(
          page - 1,
          styles['back'],
          <>
            <Chevron back />
            <span className={styles['word']}>Previous</span>
          </>,
        )}
        {pageNumbers(page, pages).map((each, at) =>
          each === 'gap' ? (
            // The first of two is always second in the row.
            <li key={at === 1 ? 'before' : 'after'} className={styles['gap']} aria-hidden="true">
              …
            </li>
          ) : (
            <li key={each}>{link(each, undefined, figure(each))}</li>
          ),
        )}
        {way(
          page + 1,
          styles['on'],
          <>
            <span className={styles['word']}>Next</span>
            <Chevron />
          </>,
        )}
      </ol>
    </nav>
  );
}
