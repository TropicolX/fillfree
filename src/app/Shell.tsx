import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { AskCard } from '../asks/AskCard';
import type { RailAsk } from '../asks/rail-ask';
import { ShownAt } from '../errors/Failure';
import { PanelLogo } from '../ui/components/Brand';
import type { NewJobs } from './new-jobs';
import { PageFrameContext, type PageFrame } from './PageHead';
import { SHOWN_ON, TITLES } from './pages';
import { hrefOf, RAIL, useRoute, type Route } from './router';
import styles from './shell.module.css';

/**
 * The dashboard (DESIGN.md section 7): a left rail on the canvas, with the logo and the pages, and
 * the page on a panel beside it.
 */
/** No new jobs, for a dashboard that counts none. */
const NONE: NewJobs = { subscribe: () => () => undefined, count: () => 0, seen: () => undefined };

/**
 * The pages that draw their own head on the brand ground and their body under it (DESIGN 7, "The
 * working pages"); the others keep the page's name over their panel.
 */
const HEADED: ReadonlySet<Route> = new Set<Route>(['jobs']);

/** A count as the rail shows it: past 99, "99+". */
const shownCount = (count: number) => (count > 99 ? '99+' : String(count));

export function Shell({
  pages,
  notice,
  fresh = NONE,
  ask,
}: {
  pages: Readonly<Record<Route, ReactNode>>;
  notice?: ReactNode;
  /** The feed's new jobs, counted beside "Jobs" until the person looks at them (SPEC 4.3). */
  fresh?: NewJobs;
  /** The ask fillfree makes for itself, under the pages, where one is due (SPEC 4.16). */
  ask?: RailAsk;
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

  // A page that draws its own heading draws it anew as it changes (loading, then its list), so
  // the one that had the focus hands it to the next, rather than leaving it on the page's body.
  const handedOn = useRef(false);
  const attach = useCallback((element: HTMLHeadingElement | null) => {
    if (element === null) {
      handedOn.current = heading.current !== null && document.activeElement === heading.current;
      heading.current = null;
      return;
    }
    heading.current = element;
    if (handedOn.current) element.focus({ preventScroll: true });
    handedOn.current = false;
  }, []);

  const frame = useMemo<PageFrame>(
    () => ({ heading: attach, notice: route === 'jobs' ? notice : undefined }),
    [attach, route, notice],
  );

  // A page's errors report it as their step: a card or SayIt can't know which page it's on.
  const shownOn = SHOWN_ON[route];
  const page =
    shownOn === undefined ? (
      pages[route]
    ) : (
      <ShownAt.Provider value={shownOn}>{pages[route]}</ShownAt.Provider>
    );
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
      <div className={styles['side']}>
        <nav className={styles['rail']} aria-label="fillfree">
          <PanelLogo />
          <ul className={styles['links']}>
            {RAIL.map((page) => {
              const count = page === 'jobs' && route !== 'jobs' ? newJobs : 0;
              return (
                <li key={page}>
                  <a
                    href={hrefOf(page)}
                    className={styles['link']}
                    aria-current={page === route ? 'page' : undefined}
                  >
                    {TITLES[page]}
                    {/* Named from what it shows, count and all, so a voice press of the
                        words on screen finds it (WCAG 2.5.3): "Jobs 12 new", "Jobs 99+ new". */}
                    {count > 0 && (
                      <>
                        <span className={styles['count']}>{shownCount(count)}</span>
                        <VisuallyHidden elementType="span">new</VisuallyHidden>
                      </>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {ask !== undefined && (
          <AskCard
            ask={ask}
            closed={() => {
              heading.current?.focus();
            }}
          />
        )}
      </div>
      {HEADED.has(route) ? (
        <main className={styles['headed']}>
          <PageFrameContext.Provider value={frame}>{page}</PageFrameContext.Provider>
        </main>
      ) : (
        <main className={styles['page']}>
          <h1 ref={heading} tabIndex={-1} className={styles['heading']}>
            {TITLES[route]}
          </h1>
          {page}
        </main>
      )}
    </div>
  );
}
