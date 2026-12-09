import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { PanelLogo } from '../ui/components/Brand';
import type { NewJobs } from './new-jobs';
import { TITLES } from './pages';
import { hrefOf, ROUTES, useRoute, type Route } from './router';
import styles from './shell.module.css';

/**
 * The dashboard (DESIGN.md section 7): a left rail on the canvas, with the logo and the pages, and
 * the page on a panel beside it.
 */
/** No new jobs, for a dashboard that counts none. */
const NONE: NewJobs = { subscribe: () => () => undefined, count: () => 0, seen: () => undefined };

/** A count as the rail shows it: past 99, "99+". */
const shownCount = (count: number) => (count > 99 ? '99+' : String(count));

export function Shell({
  pages,
  notice,
  fresh = NONE,
}: {
  pages: Readonly<Record<Route, ReactNode>>;
  notice?: ReactNode;
  /** The feed's new jobs, counted beside "Jobs" until the person looks at them (SPEC 4.3). */
  fresh?: NewJobs;
}) {
  const route = useRoute();
  // Not counted on the feed itself: the feed's page shows what's new, and marks it seen.
  const newJobs = useSyncExternalStore(fresh.subscribe, fresh.count);
  const heading = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);

  // After a move, focus lands on the new page's heading, so keyboard and screen-reader users start
  // there. The first page leaves focus where the browser puts it.
  useEffect(() => {
    if (opened.current) heading.current?.focus();
    opened.current = true;
  }, [route]);

  return (
    <div className={styles['shell']}>
      {/* A button, not a #main link: the address is the router's, so a link would change pages. */}
      <button
        type="button"
        className={styles['skip']}
        onClick={() => {
          heading.current?.focus();
        }}
      >
        Skip to the page
      </button>
      <nav className={styles['rail']} aria-label="fillfree">
        <PanelLogo />
        <ul className={styles['links']}>
          {ROUTES.map((page) => {
            const count = page === 'jobs' && route !== 'jobs' ? newJobs : 0;
            return (
              <li key={page}>
                <a
                  href={hrefOf(page)}
                  className={styles['link']}
                  aria-current={page === route ? 'page' : undefined}
                  {...(count > 0
                    ? { 'aria-label': `${TITLES[page]}, ${count.toLocaleString()} new` }
                    : {})}
                >
                  {TITLES[page]}
                  {count > 0 && (
                    <span className={styles['count']} aria-hidden="true">
                      {shownCount(count)}
                    </span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <main className={styles['page']}>
        <h1 ref={heading} tabIndex={-1} className={styles['heading']}>
          {TITLES[route]}
        </h1>
        {route === 'jobs' && notice}
        {pages[route]}
      </main>
    </div>
  );
}
