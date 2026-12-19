import { createContext, useContext, type CSSProperties, type ReactNode, type Ref } from 'react';
import { Segments } from '../ui/components/Progress';
import styles from './page-head.module.css';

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
  /** What the dashboard shows at the top of the page's body, where something is due. */
  notice?: ReactNode;
}

export const PageFrameContext = createContext<PageFrame | undefined>(undefined);

/** How far toward its target a page is, as its head says it under the sentence. */
export interface HeadProgress {
  /** What's done, in words: "2 of 10 sent this week". */
  words: string;
  /** Its bar, where there's a target: how many are done, of how many. */
  bar?: { done: number; of: number } | undefined;
}

/** The most a target can be and still take a segment each: thinner ones don't read. */
const SEGMENTS_MOST = 15;

export function PageHead({
  title,
  line,
  counting = false,
  sentence,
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
          {progress !== undefined && (
            <div className={styles['progress']}>
              {progress.bar !== undefined && <HeadBar {...progress.bar} />}
              <p className={styles['progressWords']}>{progress.words}</p>
            </div>
          )}
        </div>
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
export function HeadWays({ main, others }: { main: ReactNode; others?: ReactNode }) {
  return (
    <div className={styles['ways']}>
      {main}
      {others !== undefined && (
        <span className={styles['others']}>
          <span className={styles['or']}>or</span>
          {others}
        </span>
      )}
    </div>
  );
}

/**
 * The page's body under its head: a calm panel, with the dashboard's notice at its top. With
 * `plain`, it has no head over it, and starts with the page's name as a plain heading instead:
 * where it shows one thing in its list's place, which the head's count and search aren't about.
 */
export function PageBody({
  children,
  plain,
}: {
  children?: ReactNode;
  /** The page's name, as the rail says it. */
  plain?: string;
}) {
  const frame = useContext(PageFrameContext);
  return (
    <div className={styles['body']}>
      {plain !== undefined && (
        <h1 ref={frame?.heading} tabIndex={-1} className={styles['plain']}>
          {plain}
        </h1>
      )}
      {frame?.notice}
      {children}
    </div>
  );
}

/**
 * A head's progress bar: a segment for each of its target, done ones filled; past 15, one bar
 * filled to its share. It only repeats the words beside it, so screen readers skip it.
 */
function HeadBar({ done, of }: { done: number; of: number }) {
  return (
    <div className={styles['bar']} aria-hidden="true">
      {of <= SEGMENTS_MOST ? (
        <Segments
          states={Array.from({ length: of }, (_, index) => (index < done ? 'done' : 'upcoming'))}
        />
      ) : (
        <span
          className={styles['share']}
          style={{ '--share': `${String(Math.min(100, (done / of) * 100))}%` } as CSSProperties}
        />
      )}
    </div>
  );
}
