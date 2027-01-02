import { useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { Added } from '../../feed/add-employer';
import { ERRORS, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { type Employer, isSameEmployer } from '../../feed/employer-board';
import { sourceName } from '../../feed/names';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Field } from '../../ui/components/Field';
import { landOnceIn, useGlide } from '../../ui/components/Glide';
import landed from '../../ui/components/landed.module.css';
import ways from '../../ui/components/row-ways.module.css';
import { showToast } from '../../ui/components/Toast';
import shell from '../shell.module.css';
import styles from './job-feed.module.css';
import { DOT } from '../../lib/text';
import { SettingsSection } from './SettingsSection';

/*
 * Settings' "Job feed" (SPEC 4.3: "company list is editable"): the employers whose own boards the
 * feed reads, each removable, and one added from its jobs page's address, which is where a board's
 * name for an employer is. Newest first, and only the first five until "Show all" (DESIGN 7, "Heads
 * that step back once learned").
 */

/** How many employers show before "Show all". */
const FIRST = 5;

/** What the section reads and keeps. */
export interface JobFeedServices {
  read: () => Promise<readonly Employer[]>;
  keep: (employers: readonly Employer[]) => Promise<void>;
  /** The employer at a jobs page's address, where its board answers there. */
  employerAt: (address: string) => Promise<Added>;
}

const NOT_A_BOARD =
  'That isn’t a jobs page on Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor or Personio.';
const MISSING = 'Paste the address of their jobs page.';
const NO_ANSWER = 'No jobs board answered at that address. Check it, then try again.';
const ALREADY = 'That employer’s already in your feed.';

/** Once it's in the list, what comes of it: the background reads its board now (`FeedNews`). */
const addedWords = ({ company }: Employer, open: number) =>
  open === 0
    ? `${company} added. It has no jobs open right now.`
    : `${company} added. Its ${open === 1 ? 'one open job is' : `${open.toLocaleString('en-US')} open jobs are`} coming into your feed.`;

const keyOf = ({ board, name }: Employer) => `${board}:${name}`;
const same = (one: Employer, other: Employer) => keyOf(one) === keyOf(other);

/** The rows of the list: the newest first, and only the first of them until all are shown. */
const rowsOf = (employers: readonly Employer[], all: boolean) =>
  [...employers].reverse().slice(0, all ? undefined : FIRST);

export function JobFeed({
  read,
  keep,
  employerAt,
  opened = false,
}: JobFeedServices & {
  /**
   * The page was opened for this section (the empty Jobs page's "Change them"): it's brought into
   * view, its heading with the keyboard, once its employers are read.
   */
  opened?: boolean;
}) {
  const [employers, setShown] = useState<readonly Employer[] | 'unread'>();
  const title = useRef<HTMLHeadingElement>(null);
  const broughtIn = useRef(false);
  // The list as it is now, for what's done after a wait: an add waits on a board for up to 20
  // seconds, and a remove meanwhile mustn't be undone by it.
  const latest = useRef<readonly Employer[] | undefined>(undefined);
  const setEmployers = (next: readonly Employer[] | 'unread') => {
    latest.current = next === 'unread' ? undefined : next;
    setShown(next);
  };
  const [typed, setTyped] = useState('');
  const typing = useRef('');
  const [wrong, setWrong] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [all, setAll] = useState(false);
  // The employer just added, said once it's kept.
  const [added, setAdded] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  // For the list's next showing: the row whose "Remove" takes the focus, where the one that had it
  // went or its "Undo" brought it back, or the title with no row left; and the one that lands.
  const focusNext = useRef<string | null>(undefined);
  const landNext = useRef<string>(undefined);

  useEffect(() => {
    const gone = new AbortController();
    read().then(
      (kept) => {
        if (!gone.signal.aborted) setEmployers(kept);
      },
      () => {
        if (!gone.signal.aborted) setEmployers('unread');
      },
    );
    return () => {
      gone.abort();
    };
  }, [read]);

  useEffect(() => {
    if (!opened || employers === undefined || broughtIn.current) return;
    broughtIn.current = true;
    title.current?.scrollIntoView({ block: 'start' });
    title.current?.focus();
  }, [opened, employers]);

  const arrives = useGlide();
  useEffect(() => {
    const row = (key: string) =>
      rows.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(key)}"]`);
    const [toFocus, toLand] = [focusNext.current, landNext.current];
    focusNext.current = undefined;
    landNext.current = undefined;
    if (toFocus !== undefined) {
      const button = toFocus === null ? undefined : row(toFocus)?.querySelector('button');
      (button ?? title.current)?.focus();
    }
    const lands = toLand === undefined ? undefined : row(toLand);
    if (lands) void landOnceIn(lands);
  }, [employers]);

  /**
   * Keeps the list, showing it at once; whether it's kept. Where it isn't, it's put back, unless
   * another change has come since, which stands.
   */
  const change = (next: readonly Employer[]): Promise<boolean> => {
    const before = latest.current;
    setEmployers(next);
    return keep(next).then(
      () => true,
      () => {
        if (latest.current === next && before !== undefined) setEmployers(before);
        return false;
      },
    );
  };

  const remove = async (employer: Employer) => {
    const now = latest.current;
    if (now === undefined) return;
    const next = now.filter((each) => !same(each, employer));
    // The row that takes its place, or the last one.
    const at = rowsOf(now, all).findIndex((each) => same(each, employer));
    const left = rowsOf(next, all);
    const following = left[Math.min(at, left.length - 1)];
    focusNext.current = following === undefined ? null : keyOf(following);
    setUnsaved(false);
    setAdded(undefined);
    if (!(await change(next))) {
      setUnsaved(true);
      return;
    }
    const place = now.findIndex((each) => same(each, employer));
    showToast({
      text: `${employer.company} removed from your feed.`,
      undo: () => putBack(employer, place),
    });
  };

  /**
   * Puts a removed employer back in its place, in the list as it's kept by then: false where it's
   * in it again already.
   */
  const putBack = async (employer: Employer, place: number): Promise<false | undefined> => {
    const kept = await read().catch(() => undefined);
    if (kept?.some((each) => same(each, employer)) === true) return false;
    if (kept !== undefined) {
      focusNext.current = keyOf(employer);
      landNext.current = keyOf(employer);
      if (await change([...kept.slice(0, place), employer, ...kept.slice(place)])) return;
    }
    showToast({ text: withCode(ERRORS.settingSaved), undo: () => putBack(employer, place) });
  };

  const add = async () => {
    const asked = typed;
    if (adding || latest.current === undefined) return;
    // The field keeps the focus, so the next one can follow: "Add" can't be pressed meanwhile.
    form.current?.querySelector('input')?.focus();
    if (asked.trim() === '') {
      setWrong(MISSING);
      return;
    }
    // Gone while it's asked again, so the same answer twice is said twice.
    setWrong(undefined);
    setAdded(undefined);
    setUnsaved(false);
    setAdding(true);
    const found = await employerAt(asked).catch((): Added => ({ is: 'no-answer' }));
    setAdding(false);
    const now = latest.current;
    const why =
      found.is === 'not-a-board'
        ? NOT_A_BOARD
        : found.is === 'no-answer'
          ? NO_ANSWER
          : now.some((each) => isSameEmployer(each, found.employer))
            ? ALREADY
            : undefined;
    setWrong(why);
    if (why !== undefined || found.is !== 'employer') return;
    // What they've typed since stays.
    if (typing.current === asked) setTyped('');
    // However long its board took, it comes in as the press's own.
    arrives();
    landNext.current = keyOf(found.employer);
    if (await change([...now, found.employer])) setAdded(addedWords(found.employer, found.open));
    else setUnsaved(true);
  };

  return (
    <SettingsSection
      id="settings-feed"
      title="Job feed"
      heading={title}
      lead="fillfree checks the employers here for new jobs every 20 minutes, with Hacker News and Remote OK."
    >
      {employers === 'unread' && <Trouble error={ERRORS.feedRead} step="settings" />}
      {employers !== undefined && employers !== 'unread' && (
        <>
          {employers.length === 0 ? (
            <p data-glide data-fades-out className={shell['sectionText']}>
              No employers yet.
            </p>
          ) : (
            <ul
              ref={rows}
              id="settings-feed-employers"
              data-glide
              data-opens
              className={styles['employers']}
              aria-label="Employers in your feed"
            >
              {rowsOf(employers, all).map((employer) => (
                <li
                  key={keyOf(employer)}
                  data-id={keyOf(employer)}
                  data-glide
                  data-fades-out
                  className={[styles['employer'], landed['row'], ways['row']].join(' ')}
                >
                  <span className={styles['name']}>
                    {employer.company}
                    <span className={styles['board']}>
                      {DOT}
                      {sourceName(employer.board)}
                    </span>
                  </span>
                  <span className={ways['later']}>
                    <Button
                      variant="link"
                      aria-label={`Remove ${employer.company}`}
                      onPress={() => {
                        void remove(employer);
                      }}
                    >
                      Remove
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {employers.length > FIRST && (
            // One button that stays where it is, so the keyboard's place stays with it.
            <div data-glide data-fades-out className={styles['more']}>
              <Button
                variant="link"
                aria-expanded={all}
                aria-controls="settings-feed-employers"
                onPress={() => {
                  setAll(!all);
                }}
              >
                {all ? 'Show fewer' : `Show all ${String(employers.length)}`}
              </Button>
            </div>
          )}
          <form
            ref={form}
            data-glide
            className={styles['add']}
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
          >
            <Field
              label="Add an employer"
              help="Their jobs page on Greenhouse, Lever, Ashby, Workable, Recruitee, Teamtailor or Personio."
              value={typed}
              onChange={(value) => {
                typing.current = value;
                setTyped(value);
                setWrong(undefined);
                setAdded(undefined);
              }}
              {...(wrong === undefined ? {} : { error: wrong })}
            />
            <NeedsInternet>
              <Button variant="secondary" type="submit" isPending={adding} working="Adding">
                Add
              </Button>
            </NeedsInternet>
          </form>
          {/* The field's error, read out as it comes, as the focus stays in the field. */}
          {wrong !== undefined && (
            <VisuallyHidden>
              <p role="alert">{wrong}</p>
            </VisuallyHidden>
          )}
          <p role="status" className={styles['said']}>
            {added !== undefined && <span data-glide>{added}</span>}
          </p>
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </>
      )}
    </SettingsSection>
  );
}
