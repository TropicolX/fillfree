import { createContext, useContext, useRef, type ReactElement, type ReactNode } from 'react';
import { reportAddress, type SiteName, type Step } from '../report/report';
import { useErrorShown } from '../totals/shown';
import type { ErrorEntry } from './errors';
import styles from './failure.module.css';
import { useInSight } from './in-sight';
import { DOT } from '../lib/text';
import { keptWhole } from '../ui/components/Whole';
import { MakeRoom } from './MakeRoom';

/** Where an error was shown, as its report names it: the step, and the site where there's one. */
export interface Shown {
  step: Step;
  site?: SiteName;
}

/**
 * The dashboard's address, for "Report it" on a page that isn't the dashboard (setup, the side
 * panel), whose own address has no report. On the dashboard it's nothing: the report is a page of
 * its own there.
 */
export const DashboardAddress = createContext('');

/**
 * Where a card is shown, for the codes under its errors: the side panel's form, with its site,
 * unless a page that shows the same cards says otherwise, as the dashboard's applications do.
 */
export const ShownAt = createContext<Shown>({ step: 'form' });

/**
 * An error's words as they're read: what didn't happen first, so that stands out, and then the
 * rest, what's safe and what to do, in the page's own colour.
 */
function Words({ children }: { children: string }) {
  const [, first = children, rest] = /^(.+?[.?!])\s+(.+)$/su.exec(children) ?? [];
  return (
    <>
      <b className={styles['first']}>{keptWhole(first)}</b>
      {rest !== undefined && <span className={styles['rest']}> {keptWhole(rest)}</span>}
    </>
  );
}

/**
 * The line under an error's words: "E101 · Report it" (DESIGN.md section 7). "Report it" opens
 * the report with the code, the step and the site filled, in a tab of its own, so nothing the
 * person was doing is lost. It's a link in a line of text, as Settings' about line has.
 */
export function ErrorCode({
  error,
  step,
  site,
  lowercase = false,
}: Shown & {
  error: Pick<ErrorEntry, 'code'>;
  /** On the Welcome page, whose words are all in lower case: "E401 · report it" (DESIGN 4). */
  lowercase?: boolean;
}) {
  // Shown, it's counted in the day's totals (SPEC 2.9), by its code and the site.
  useErrorShown(error.code, site);
  const href = reportAddress(useContext(DashboardAddress), {
    code: error.code,
    step,
    ...(site === undefined ? {} : { site }),
  });
  return (
    <p className={styles['code']}>
      {error.code}
      <span aria-hidden="true">{DOT}</span>
      <a href={href} target="_blank" rel="noreferrer">
        {lowercase ? 'report it' : 'Report it'}
      </a>
    </p>
  );
}

/**
 * An error's words, said as they appear, and under them its code. The words keep the look of the
 * place they're in (`className`); the code line is outside what's said, so it isn't read out with
 * them. Words said with the names in them come with their entry's code; a stop the person asked
 * for has none, and no line.
 */
export function Failure({
  error,
  className,
  details,
  way,
  lowercase = false,
  role = 'alert',
  ...shown
}: Shown & {
  error: Pick<ErrorEntry, 'words'> & { code?: string | undefined };
  className?: string | undefined;
  /** What the words name, set out under them and over the code and said with them: the fields an
   *  undo left in. */
  details?: ReactElement | undefined;
  /** What to do about it, where that's a press: under the words, over the code, which is last. */
  way?: ReactNode;
  /** On the Welcome page, whose words are all in lower case (DESIGN 4). */
  lowercase?: boolean;
  /** A status where the words come in the place of what was there, said when the reader's free. */
  role?: 'alert' | 'status';
}) {
  const { code } = error;
  const whole = useRef<HTMLDivElement>(null);
  useInSight(whole);
  const words = (
    <p
      role={details === undefined ? role : undefined}
      className={className === undefined ? styles['words'] : `${styles['words']} ${className}`}
    >
      <Words>{error.words}</Words>
    </p>
  );
  return (
    <div ref={whole} className={styles['failure']}>
      {details === undefined ? (
        words
      ) : (
        <div role={role} className={styles['said']}>
          {words}
          {details}
        </div>
      )}
      {Boolean(way) && <div>{way}</div>}
      <MakeRoom code={code} lowercase={lowercase} {...shown} />
      {code !== undefined && <ErrorCode error={{ code }} lowercase={lowercase} {...shown} />}
    </div>
  );
}
