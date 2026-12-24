import { useEffect, useRef, useState } from 'react';
import type { Added } from '../../feed/add-employer';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import type { Employer } from '../../feed/employer-board';
import { sourceName } from '../../feed/names';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { useGlide } from '../../ui/components/Glide';
import { useLongWait } from '../../ui/components/long-wait';
import ways from '../../ui/components/row-ways.module.css';
import shell from '../shell.module.css';
import styles from './job-feed.module.css';
import { DOT } from '../../lib/text';

/*
 * Settings' "Job feed" (SPEC 4.3: "company list is editable, with a sensible starter list"): the
 * employers whose own boards the feed reads, each removable, and one added from its
 * jobs page's address, which is where a board's name for an employer is. Newest first, so the ones
 * they added lead the ones it came with, and only the first five until "Show all" (DESIGN 7,
 * "Heads that step back once learned").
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

const NOT_A_BOARD = 'That isn’t a jobs page on Greenhouse, Lever, Ashby or Workable.';
const NO_ANSWER = 'No jobs board answered at that address. Check it, then try again.';
const ALREADY = 'That employer’s already in your feed.';

const same = (one: Employer, other: Employer) =>
  one.board === other.board && one.name === other.name;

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
  const long = useLongWait(adding);
  const [unsaved, setUnsaved] = useState(false);
  const [all, setAll] = useState(false);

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

  useGlide();
  /**
   * Keeps the list, showing it at once. Where it doesn't save, it's put back, unless another
   * change has come since, which stands.
   */
  const change = (next: readonly Employer[]) => {
    const before = latest.current;
    if (before === undefined) return;
    setEmployers(next);
    setUnsaved(false);
    keep(next).catch(() => {
      if (latest.current === next) setEmployers(before);
      setUnsaved(true);
    });
  };

  const add = async () => {
    const asked = typed;
    if (latest.current === undefined || asked.trim() === '') return;
    setAdding(true);
    const found = await employerAt(asked).catch((): Added => ({ is: 'no-answer' }));
    setAdding(false);
    const now = latest.current;
    const why =
      found.is === 'not-a-board'
        ? NOT_A_BOARD
        : found.is === 'no-answer'
          ? NO_ANSWER
          : now.some((each) => same(each, found.employer))
            ? ALREADY
            : undefined;
    setWrong(why);
    if (why !== undefined || found.is !== 'employer') return;
    // What they've typed since stays.
    if (typing.current === asked) setTyped('');
    change([...now, found.employer]);
  };

  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-feed">
      <h2 id="settings-feed" ref={title} tabIndex={-1} className={shell['sectionTitle']}>
        Job feed
      </h2>
      <p className={shell['sectionText']}>
        fillfree reads these employers’ job boards every 20 minutes, with Hacker News and Remote OK.
      </p>
      {employers === 'unread' && (
        <Failure error={ERRORS.feedRead} step="settings" className={styles['problem']} />
      )}
      {employers !== undefined && employers !== 'unread' && (
        <>
          {employers.length === 0 ? (
            <p data-glide data-fades-out className={shell['sectionText']}>
              No employers yet.
            </p>
          ) : (
            <ul
              id="settings-feed-employers"
              data-glide
              data-opens
              className={styles['employers']}
              aria-label="Employers in your feed"
            >
              {[...employers]
                .reverse()
                .slice(0, all ? undefined : FIRST)
                .map((employer) => (
                  <li
                    key={`${employer.board}:${employer.name}`}
                    data-glide
                    data-fades-out
                    className={`${styles['employer'] ?? ''} ${ways['row'] ?? ''}`}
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
                          change(employers.filter((each) => !same(each, employer)));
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
            data-glide
            className={styles['add']}
            onSubmit={(event) => {
              event.preventDefault();
              void add();
            }}
          >
            <Field
              label="Add an employer"
              help="Their jobs page on Greenhouse, Lever, Ashby or Workable."
              value={typed}
              onChange={(value) => {
                typing.current = value;
                setTyped(value);
                setWrong(undefined);
              }}
              {...(wrong === undefined ? {} : { error: wrong })}
            />
            <Button variant="secondary" type="submit" isDisabled={adding}>
              {long ? 'Adding…' : 'Add'}
            </Button>
          </form>
          {unsaved && (
            <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
          )}
        </>
      )}
    </section>
  );
}
