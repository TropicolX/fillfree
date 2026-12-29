import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button, ButtonLink } from './Button';
import styles from './states.module.css';
import { keptWhole } from './Whole';

interface Action {
  label: string;
  onPress: () => void;
  /** While what it started is under way: the button says so in its label and can't be pressed. */
  pending?: boolean;
}

/** A way on that's another page: a link, so it can be opened in a new tab too. */
interface Way {
  label: string;
  href: string;
  /** Opened in a tab of its own, as the side panel's ways to the dashboard are. */
  newTab?: boolean;
}

/**
 * A screen with nothing in it yet (DESIGN.md section 6): a small brand surface with one lowercase
 * line, one sentence and the one thing to do next.
 */
export function EmptyState({
  title,
  children,
  action,
  after,
  aside,
  focus = false,
  turns = false,
  depth,
}: {
  /** One lowercase line, with exactly one word on a `<Highlighter size="title">`. */
  title: ReactNode;
  /**
   * One sentence: what will be here, and how it gets here. Left out where the person knows it
   * already, as the panel's LinkedIn states once they've been used.
   */
  children?: ReactNode;
  /** The one thing to do next. */
  action?: Action | Way;
  /** Under it, a quieter way on where there's one, and what's said about it. */
  after?: ReactNode;
  /** At the right of its line and sentence, as a job's fit is. */
  aside?: ReactNode;
  /**
   * Its line takes the focus, as it comes back in the place of what had it (the panel's job
   * saved, after "Skip" or "Done"), so the keyboard keeps its place and it's read out. A card that
   * turns into another names each, so each takes it as it comes.
   */
  focus?: boolean | string;
  /**
   * In a column whose presses move its rows (`glideRows`), a card that a press turns into its next
   * state: what's new in it comes in, and its foot moves to its new place round it.
   */
  turns?: boolean;
  /** How far in the card itself is, where it takes another view's place in that column. */
  depth?: number;
}) {
  const heading = useId();
  const line = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus !== false) line.current?.focus();
  }, [focus]);
  return (
    <section
      className={`${styles['empty'] ?? ''} ${aside === undefined ? '' : (styles['sided'] ?? '')}`}
      data-surface="brand"
      aria-labelledby={heading}
      data-depth={depth}
      {...(turns && { 'data-glide-rows': '', 'data-edged': '' })}
    >
      <h2
        id={heading}
        ref={line}
        className={styles['emptyTitle']}
        {...(focus === false ? {} : { tabIndex: -1 })}
      >
        {title}
      </h2>
      {children !== undefined && <p className={styles['emptyText']}>{children}</p>}
      {aside !== undefined && <div className={styles['aside']}>{aside}</div>}
      {action !== undefined &&
        ('href' in action ? (
          <ButtonLink
            variant="cta"
            href={action.href}
            {...(action.newTab === true ? { target: '_blank', rel: 'noreferrer' } : {})}
          >
            {action.label}
          </ButtonLink>
        ) : (
          <Button variant="cta" isPending={action.pending ?? false} onPress={action.onPress}>
            {action.label}
          </Button>
        ))}
      {after}
    </section>
  );
}

/**
 * Something failed where content should be: what happened, what to do next, and a way to try
 * again. It's announced as soon as it shows.
 */
export function ErrorState({
  title,
  children,
  action,
  code,
}: {
  /** What happened: "Couldn’t load the feed." */
  title: string;
  /** What to do next, in one sentence. */
  children: ReactNode;
  action?: Action;
  /**
   * Its code and "Report it" (DESIGN.md section 7): under the button, in line with the words, and
   * outside what's announced, so the words are said alone.
   */
  code?: ReactNode;
}) {
  const state = (
    <div className={styles['error']} role="alert">
      <svg className={styles['errorIcon']} viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
      </svg>
      <div className={styles['errorBody']}>
        <p className={styles['errorTitle']}>{keptWhole(title)}</p>
        <p className={styles['errorText']}>
          {typeof children === 'string' ? keptWhole(children) : children}
        </p>
        {action !== undefined && (
          <Button variant="secondary" onPress={action.onPress}>
            {action.label}
          </Button>
        )}
      </div>
    </div>
  );
  return code === undefined ? (
    state
  ) : (
    <div className={styles['errorWithCode']}>
      {state}
      <div className={styles['errorCode']}>{code}</div>
    </div>
  );
}

/**
 * A search that found nothing, in the list's place: the error state's words without its icon, as
 * nothing went wrong, and the way back to everything, or a way to find more with that after it.
 */
export function NothingFound({
  title,
  children,
  ...on
}: {
  /** What was looked for and not found: "No jobs match this search." */
  title: string;
  /** What to try instead, in one sentence. */
  children: ReactNode;
} & (
  | {
      action: Action;
      /** A quieter way on beside it. */
      after?: Action | undefined;
    }
  /** What to give for the way on, with its own button. */
  | { ask: ReactNode }
)) {
  return (
    <div className={styles['errorBody']}>
      <p className={styles['errorTitle']}>{keptWhole(title)}</p>
      <p className={styles['errorText']}>{children}</p>
      {'ask' in on ? (
        on.ask
      ) : (
        <div className={styles['ways']}>
          <Button
            variant="secondary"
            isPending={on.action.pending ?? false}
            onPress={on.action.onPress}
          >
            {on.action.label}
          </Button>
          {on.after !== undefined && (
            <Button variant="link" onPress={on.after.onPress}>
              {on.after.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
