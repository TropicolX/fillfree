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
import { Back } from './Back';
import type { RailAsk } from '../asks/rail-ask';
import { ShownAt } from '../errors/Failure';
import { PanelLogo } from '../ui/components/Brand';
import type { Live } from './live';
import type { NewJobs } from './new-jobs';
import { PageFrameContext, type PageFrame } from './PageHead';
import { SHOWN_ON, TITLES } from './pages';
import { hrefOf, RAIL, useRoute, type Route } from './router';
import styles from './shell.module.css';
import { NOTHING, useWaiting, type Waiting } from './waiting';

/**
 * The dashboard (DESIGN.md section 7): a left rail on the canvas, with the logo and the pages, and
 * the page on a panel beside it.
 */
/** No new jobs, for a dashboard that counts none. */
const NONE: NewJobs = { subscribe: () => () => undefined, count: () => 0, seen: () => undefined };

/** Nothing waiting, for a dashboard that counts none on Applications and Interviews. */
const NONE_WAITING: Live<Waiting> = { subscribe: () => () => undefined, value: () => NOTHING };

/**
 * The pages that draw their own head on the brand ground and their body under it (DESIGN 7, "The
 * working pages"); the others keep the page's name over their panel.
 */
const HEADED: ReadonlySet<Route> = new Set<Route>([
  'jobs',
  'applications',
  'interviews',
  'profiles',
  'stories',
  'documents',
]);

/**
 * A page that isn't in the rail, by the rail's page it's part of: the report is one of Settings'
 * parts, so Settings is lit while it shows (DESIGN 7, "Report a problem").
 */
const PART_OF: Partial<Record<Route, Route>> = { report: 'settings' };

/** A count as the rail shows it: past 99, "99+". */
const shownCount = (count: number) => (count > 99 ? '99+' : String(count));

export function Shell({
  pages,
  notice,
  fresh = NONE,
  waiting = NONE_WAITING,
  clock = Date.now,
  ask,
}: {
  pages: Readonly<Record<Route, ReactNode>>;
  notice?: ReactNode;
  /** The feed's new jobs, counted beside "Jobs" until the person looks at them (SPEC 4.3). */
  fresh?: NewJobs;
  /** What's waiting on Applications and Interviews, counted beside them (DESIGN 7, "The rail"). */
  waiting?: Live<Waiting>;
  /** The time now, as what's waiting is counted against it. */
  clock?: () => number;
  /** The ask fillfree makes for itself, under the pages, where one is due (SPEC 4.16). */
  ask?: RailAsk;
}) {
  const route = useRoute();
  const partOf = PART_OF[route];
  const newJobs = useSyncExternalStore(fresh.subscribe, fresh.count);
  const { due, coming } = useWaiting(waiting, clock);
  // Each page's count, and what it says to screen readers after its number. New jobs aren't
  // counted on the feed itself, whose page shows what's new and marks it seen; what's waiting is
  // counted on its own page too, as looking at it leaves it waiting.
  const counted: Partial<Record<Route, readonly [number, string]>> = {
    jobs: [route === 'jobs' ? 0 : newJobs, 'new'],
    applications: [due, due === 1 ? 'step due' : 'steps due'],
    interviews: [coming, 'coming up'],
  };
  const heading = useRef<HTMLHeadingElement>(null);
  // The titles of the one thing a page shows in its list's place: the one in view is focused in
  // the page's heading's place, as a way in kept under a story open over it isn't.
  const titles = useRef(new Set<HTMLHeadingElement>());
  const opened = useRef(false);
  const toPage = useCallback(() => {
    const shown = [...titles.current].find((each) => each.checkVisibility());
    (shown ?? heading.current)?.focus();
  }, []);

  // After a move, focus lands on the new page's heading, so keyboard and screen-reader users start
  // there. The first page leaves focus where the browser puts it.
  useEffect(() => {
    if (opened.current) toPage();
    opened.current = true;
  }, [route, toPage]);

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

  // A thing's title takes the focus from the page's heading as it's drawn (a job's resume, once
  // it's read), and hands it on to one drawn in its place in the same change; once that change
  // is over, as on the browser's Back to the list, a title drawn later takes nothing.
  const titleHandedOn = useRef(false);
  const title = useCallback((element: HTMLHeadingElement) => {
    titles.current.add(element);
    const taking =
      titleHandedOn.current ||
      (heading.current !== null && document.activeElement === heading.current);
    titleHandedOn.current = false;
    if (taking && element.checkVisibility()) element.focus({ preventScroll: true });
    return () => {
      titles.current.delete(element);
      if (document.activeElement !== element) return;
      titleHandedOn.current = true;
      queueMicrotask(() => {
        titleHandedOn.current = false;
      });
    };
  }, []);

  const frame = useMemo<PageFrame>(
    () => ({ heading: attach, title, notice: route === 'jobs' ? notice : undefined }),
    [attach, title, route, notice],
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
      <button type="button" className={styles['skip']} onClick={toPage}>
        Skip to the page
      </button>
      <div className={styles['side']}>
        <nav className={styles['rail']} aria-label="fillfree">
          <PanelLogo />
          <ul className={styles['links']}>
            {RAIL.map((page) => {
              const [count, said] = counted[page] ?? [0, ''];
              return (
                <li key={page}>
                  <a
                    href={hrefOf(page)}
                    className={styles['link']}
                    data-own-focus
                    // The page shown, or the one it's part of: where they are, not the page.
                    aria-current={page === route ? 'page' : page === partOf ? 'true' : undefined}
                  >
                    {TITLES[page]}
                    {/* Named from what it shows, count and all, so a voice press of the
                        words on screen finds it (WCAG 2.5.3): "Jobs 12 new", "Jobs 99+ new",
                        "Applications 2 steps due", "Interviews 1 coming up". */}
                    {count > 0 && (
                      <>
                        <span className={styles['count']}>{shownCount(count)}</span>
                        <VisuallyHidden elementType="span">{said}</VisuallyHidden>
                      </>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {ask !== undefined && <AskCard ask={ask} closed={toPage} />}
      </div>
      {HEADED.has(route) ? (
        <main className={styles['headed']}>
          <PageFrameContext.Provider value={frame}>{page}</PageFrameContext.Provider>
        </main>
      ) : (
        <main className={styles['page']}>
          {/* A page opened from another has its way back, as a job's detail has: the report
              from Settings. */}
          {partOf !== undefined && <Back to={hrefOf(partOf)}>{`Back to ${TITLES[partOf]}`}</Back>}
          <h1 ref={heading} tabIndex={-1} className={styles['heading']}>
            {TITLES[route]}
          </h1>
          {page}
        </main>
      )}
    </div>
  );
}
