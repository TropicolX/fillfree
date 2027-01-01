import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button, ButtonLink } from './Button';
import { useHandsOn } from './hand-on';
import styles from './states.module.css';
import { Told } from './Told';
import { keptWhole } from './Whole';

interface Action {
  label: string;
  onPress: () => void;
  /** While what it started is under way, when it can't be pressed again, and what it says then. */
  pending?: boolean;
  working?: string;
}

/** A way on that's another page: a link, so it can be opened in a new tab too. */
interface Way {
  label: string;
  href: string;
  /** Opened in a tab of its own, as the side panel's ways to the dashboard are. */
  newTab?: boolean;
}

/** What a card of one line, one sentence and one thing to do is given, on either ground. */
interface Card {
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
}

/**
 * Nothing here yet (DESIGN.md section 6, "Blank paper"): a clean sheet with one lowercase line, one
 * sentence and the first thing to do, white in dark too, as paper is.
 */
export function EmptyState(props: Card) {
  return <LineCard {...props} on="paper" />;
}

/** One of the large moments (DESIGN.md section 6): the same on a small brand surface. */
export function BrandCard(props: Card) {
  return <LineCard {...props} on="brand" />;
}

function LineCard({
  on,
  title,
  children,
  action,
  after,
  aside,
  focus = false,
  turns = false,
  depth,
}: Card & { on: 'paper' | 'brand' }) {
  const paper = on === 'paper';
  const heading = useId();
  const line = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus !== false) line.current?.focus();
  }, [focus]);
  return (
    <section
      className={[
        styles['empty'],
        paper ? styles['sheet'] : styles['brand'],
        aside === undefined ? '' : styles['sided'],
      ].join(' ')}
      {...(paper ? { 'data-theme': 'light' } : { 'data-surface': 'brand' })}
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
            variant={paper ? 'primary' : 'cta'}
            href={action.href}
            {...(action.newTab === true ? { target: '_blank', rel: 'noreferrer' } : {})}
          >
            {action.label}
          </ButtonLink>
        ) : (
          <Button
            variant={paper ? 'primary' : 'cta'}
            isPending={action.pending ?? false}
            {...(action.working === undefined ? {} : { working: action.working })}
            onPress={action.onPress}
          >
            {action.label}
          </Button>
        ))}
      {after}
    </section>
  );
}

/** What's said in the place of what didn't come, and the ways on from it. */
function Reason({
  title,
  children,
  action,
  after,
  code,
  page = false,
  calm = false,
  id,
}: {
  title: string;
  children?: ReactNode;
  id?: string | undefined;
  action?: Action | undefined;
  after?: ReactNode;
  code?: ReactNode;
  page?: boolean;
  /** A no, which isn't a fault. */
  calm?: boolean;
}) {
  const words = typeof children === 'string' ? keptWhole(children) : children;
  const ways = action !== undefined || after !== undefined;
  const place = useRef<HTMLDivElement>(null);
  useHandsOn(place);
  return (
    <div ref={place} className={styles['place']}>
      <div className={styles['reason']} data-calm={calm || undefined} data-page={page || undefined}>
        {/* Said by itself: its ways and its code are found after it. */}
        <div id={id} role={calm ? undefined : 'alert'} className={styles['reasonWords']}>
          {page ? (
            <>
              <h2 className={styles['reasonTitle']}>{keptWhole(title)}</h2>
              {words !== undefined && <p>{words}</p>}
            </>
          ) : (
            <p>
              <b>{keptWhole(title)}</b>
              {words !== undefined && (
                <> {typeof words === 'string' ? <span>{words}</span> : words}</>
              )}
            </p>
          )}
        </div>
        {(ways || code !== undefined) && (
          <div className={styles['waysOn']}>
            {action !== undefined && (
              <Button
                variant={page ? 'primary' : 'secondary'}
                isPending={action.pending ?? false}
                {...(action.working === undefined ? {} : { working: action.working })}
                onPress={action.onPress}
              >
                {action.label}
              </Button>
            )}
            {after}
            {code !== undefined && <div className={styles['reasonCode']}>{code}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Something that should be here didn't come (DESIGN.md section 6, "Trouble"): what, then what's
 * safe where that's known, and one way on, on a ground of its own in the place it would have had.
 * It's announced as soon as it shows. For a whole page (`page`) it's as big as the page's own words.
 */
export function ErrorState(props: {
  /** What happened: "Couldn’t load the feed." */
  title: string;
  /** What's safe, or what to do next, in one sentence. */
  children?: ReactNode;
  action?: Action | undefined;
  /** A quieter way on beside it, a link. */
  after?: ReactNode;
  /**
   * Its code and "Report it" (DESIGN.md section 7): last and quiet, and outside what's announced, so
   * the words are said alone.
   */
  code?: ReactNode;
  page?: boolean;
}) {
  return <Reason {...props} />;
}

/**
 * The same where the person, or their browser, said no (DESIGN.md section 6, "A no"): blue and
 * calm, as an answer isn't a fault. It says what still works, and keeps the way to say yes later.
 */
export function Refused(props: {
  /** What isn't allowed: "You didn’t allow northwind.example." */
  title: string;
  /** What that means, and what still works. */
  children?: string;
  /** The way to say yes. */
  action?: Action | undefined;
  /** What still works, as a link. */
  after?: ReactNode;
  /** For the press it answers to be described by. */
  id?: string;
}) {
  return (
    <>
      <Reason {...props} calm />
      {/* It answers a press of theirs, so it's told when the reader's free. */}
      <Told>{[props.title, props.children].filter(Boolean).join(' ')}</Told>
    </>
  );
}

/**
 * A search that found nothing, in the list's place: what was asked for, as big as the page's own
 * words, as nothing went wrong, and the way back to some, or a way to find more with that after it.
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
    <div className={styles['place']}>
      <div className={styles['none']}>
        <p className={styles['noneTitle']}>{keptWhole(title)}</p>
        <p className={styles['noneText']}>{children}</p>
        {'ask' in on ? (
          on.ask
        ) : (
          <div className={styles['waysOn']}>
            <Button
              variant="primary"
              isPending={on.action.pending ?? false}
              {...(on.action.working === undefined ? {} : { working: on.action.working })}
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
    </div>
  );
}
