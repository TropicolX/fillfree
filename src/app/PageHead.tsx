import {
  createContext,
  useCallback,
  useContext,
  type ReactNode,
  type Ref,
  type RefCallback,
} from 'react';
import type { WeekDays as Week } from './applications/weekly-goal';
import { TargetBar, useFilling } from '../ui/components/Progress';
import { Tally } from '../ui/components/Tally';
import styles from './page-head.module.css';
import { WeekDays } from './WeekDays';

/*
 * A working page as DESIGN 7 draws it ("The working pages: a brand head, a calm body"): a head on
 * the brand ground with the page's name, its one number said as a thing, a sentence of what's
 * counted, its progress toward a target where it has one, and the page's one main action, and
 * under it the page's body on a calm panel. The full head, with its picture, is the page's welcome,
 * for when it's empty; once it has something on it, the head is a band ("The head steps aside once
 * the page has something on it"), its line smaller and its ways at its end.
 */

/** What the dashboard gives a page that draws its own head. */
export interface PageFrame {
  /**
   * The page's heading, which the dashboard focuses after a move and from "Skip to the page", and
   * which hands its focus on to the heading drawn in its place.
   */
  heading: Ref<HTMLHeadingElement>;
  /**
   * Gives the dashboard the title of the one thing a page shows in its list's place, which takes
   * the focus in the page's heading's place while it's in view (DESIGN 7, "One thing's page starts
   * with the thing"); what it returns takes it back.
   */
  title: (element: HTMLHeadingElement) => () => void;
  /**
   * What the dashboard shows at the top of the page's body, where something is due, given whether
   * the page is `empty`, with nothing on it yet.
   */
  notice?: ((empty: boolean) => ReactNode) | undefined;
}

export const PageFrameContext = createContext<PageFrame | undefined>(undefined);

const given = (ref: Ref<HTMLHeadingElement> | undefined, element: HTMLHeadingElement | null) => {
  if (typeof ref === 'function') ref(element);
  else if (ref) ref.current = element;
};

/**
 * The ref for the title of the one thing a page shows in its list's place: given the dashboard,
 * so a move to it and "Skip to the page" land there, and the page's own where it has one.
 */
export function useThingTitle(own?: Ref<HTMLHeadingElement>): RefCallback<HTMLHeadingElement> {
  const title = useContext(PageFrameContext)?.title;
  return useCallback(
    (element: HTMLHeadingElement | null) => {
      if (element === null) return;
      const taken = title?.(element);
      given(own, element);
      return () => {
        taken?.();
        given(own, null);
      };
    },
    [title, own],
  );
}

/** How far toward its target a page is, as its head says it under the sentence. */
export interface HeadProgress {
  /** What's done, in words: "2 of 10 sent this week", its count drawn to move where it can. */
  words: ReactNode;
  /**
   * How many were ever sent, said before the words, which go on from it: "14 sent so far, none yet
   * this week"; none, and nothing's said of it.
   */
  total?: number | undefined;
  /** Its bar, where there's a target: how many are done, of how many. */
  bar?: { done: number; of: number } | undefined;
  /** The week day by day, drawn in the bar's place where there's no target. */
  days?: Week | undefined;
  /** A link about it, ending its line: the weekly goal's. */
  link?: ReactNode;
  /** What stands in its place while it's being changed: the weekly goal's form. */
  form?: ReactNode;
}

export function PageHead({
  title,
  line,
  counting = false,
  sentence,
  standing,
  progress,
  children,
  search,
  picture,
  band = false,
}: {
  /** The page's name, as the rail says it: its heading. */
  title: string;
  /** One lowercase line saying the page's number as a thing, one word on the highlighter. */
  line?: ReactNode;
  /** While the line's number is worked out: its place is held, at its height. */
  counting?: boolean;
  /** What's counted, in a sentence. */
  sentence?: ReactNode;
  /**
   * A line of its own under the sentence, its lead-in (`data-lead`) muted: what changed since the
   * last visit, on Jobs.
   */
  standing?: ReactNode;
  /** How far toward its target the page is, under the sentence. */
  progress?: HeadProgress | undefined;
  /** The page's ways: its one main action, and the others after "or". */
  children?: ReactNode;
  /** The page's search, in the ways' place: under the words, on a band too. */
  search?: ReactNode;
  /** The page's own picture at the head's right edge, from the window's 1280px; not on a band. */
  picture?: ReactNode;
  /** The head as a band, for a page with something on it, or while it's read. */
  band?: boolean;
}) {
  const frame = useContext(PageFrameContext);
  // One gone while the page is open fills its segment, the goal's next or today's (DESIGN 7,
  // "Progress moves where it's seen").
  const filling = useFilling(progress?.bar?.done);
  // Today as one segment, done or not, so it fills as it's done.
  const days = progress?.days;
  const todayDone = days === undefined ? undefined : Number((days.sent[days.today] ?? 0) > 0);
  const todayFills = useFilling(todayDone) !== undefined;
  // Over a search, at the band's end, where another page has its ways (DESIGN 7, "The week with the
  // search's total").
  const atEnd = band && search !== undefined && children === undefined;
  const far =
    progress !== undefined &&
    (progress.form ?? (
      <div className={styles['progress']} data-at-end={atEnd || undefined}>
        <div className={styles['beside']}>
          <p className={styles['progressWords']}>
            {progress.total !== undefined && progress.total > 0 && (
              <>
                <span className={styles['total']}>
                  <span className={styles['totalCount']}>
                    <Tally count={progress.total} />
                  </span>{' '}
                  sent so far
                </span>
                <span className={styles['then']}>, </span>
              </>
            )}
            <span className={styles['now']}>{progress.words}</span>
          </p>
          {progress.link}
        </div>
        {progress.bar !== undefined ? (
          <div className={styles['bar']}>
            <TargetBar {...progress.bar} {...(filling === undefined ? {} : { filling })} />
          </div>
        ) : (
          progress.days !== undefined && (
            <div className={styles['bar']}>
              <WeekDays
                {...progress.days}
                {...(todayFills ? { filling: progress.days.today } : {})}
              />
            </div>
          )
        )}
      </div>
    ));
  return (
    <header className={styles['head']} data-surface="brand" data-band={band || undefined}>
      <div className={styles['words']}>
        <div className={styles['says']}>
          <h1 ref={frame?.heading} tabIndex={-1} className={styles['title']}>
            {title}
          </h1>
          {counting ? (
            <span className={styles['held']} aria-hidden="true" />
          ) : (
            line !== undefined && <p className={styles['line']}>{line}</p>
          )}
          {sentence !== undefined && <p className={styles['sentence']}>{sentence}</p>}
          {standing !== undefined && <p className={styles['standing']}>{standing}</p>}
          {!atEnd && far}
        </div>
        {atEnd && far}
        {children !== undefined && <div className={styles['action']}>{children}</div>}
        {search !== undefined && <div className={styles['search']}>{search}</div>}
      </div>
      {!band && picture !== undefined && (
        <div className={styles['picture']} aria-hidden="true">
          {picture}
        </div>
      )}
    </header>
  );
}

/**
 * A head's ways to start: the main one as the white pill, then "or" and the others as links. The
 * links go to the next line together when they don't fit beside the pill, never one on its own.
 */
export function HeadWays({
  main,
  others,
  or = true,
}: {
  main: ReactNode;
  others?: ReactNode;
  /** Whether the others are ways instead of the main one, not what's come of one. */
  or?: boolean;
}) {
  return (
    <div className={styles['ways']}>
      {main}
      {others !== undefined && (
        <span className={styles['others']}>
          {or && <span className={styles['or']}>or</span>}
          {others}
        </span>
      )}
    </div>
  );
}

/**
 * The page's body under its head: a calm panel, with the dashboard's notice at its top. With
 * `plain`, it has no head over it, and starts with the page's name as a plain heading instead:
 * where the page couldn't be read. With `one`, it shows one thing in its list's place, which the
 * head's count and search aren't about: the page's name is its heading for screen readers alone,
 * and the thing's own title leads, with no notice over it (DESIGN 7, "One thing's page starts
 * with the thing"). `hidden` keeps it, and what's in it, while a thing's own page shows in its
 * place (DESIGN 7, "A thing's head").
 */
export function PageBody({
  children,
  plain,
  one,
  hidden = false,
  empty = false,
  reading = false,
  fills = false,
}: {
  children?: ReactNode;
  /** The page's name, as the rail says it. */
  plain?: string;
  /** The page's name, as the rail says it, said and not drawn. */
  one?: string;
  hidden?: boolean;
  /** Whether the page has nothing on it yet, for the notice to say more. */
  empty?: boolean;
  /** While what's on the page is read: the notice waits to know whether it's empty. */
  reading?: boolean;
  /** Whether it and the last thing in it reach down to the window's foot. */
  fills?: boolean;
}) {
  const frame = useContext(PageFrameContext);
  const name = plain ?? one;
  return (
    <div className={styles['body']} hidden={hidden} data-fills={fills || undefined}>
      {name !== undefined && (
        <h1
          ref={frame?.heading}
          tabIndex={-1}
          className={one === undefined ? styles['plain'] : styles['said']}
        >
          {name}
        </h1>
      )}
      {one === undefined && !reading && frame?.notice?.(empty)}
      {children}
    </div>
  );
}
