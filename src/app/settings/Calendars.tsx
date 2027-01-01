import { useEffect, useId, useRef, useState } from 'react';
import {
  addressOf,
  type Added,
  type Calendars,
  type CalendarShown,
  type Removed,
} from '../../calendars/calendars';
import { type CalendarProblem, MOST_CALENDARS } from '../../calendars/setting';
import { ERRORS, type ErrorEntry, NAMED_ERRORS, named, withCode } from '../../errors/errors';
import { ErrorCode, Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { logger } from '../../lib/logger';
import { Field } from '../../ui/components/Field';
import { landOnceIn, useGlide } from '../../ui/components/Glide';
import landed from '../../ui/components/landed.module.css';
import { showToast } from '../../ui/components/Toast';
import shell from '../shell.module.css';
import {
  ADD_CALENDAR,
  addedWords,
  ADDRESS_ELSEWHERE,
  ADDRESS_HELP,
  ADDRESS_LABEL,
  ALLOW,
  allowAgain,
  ALREADY_ADDED,
  AT_MOST,
  CALENDARS_LEAD,
  NOT_AN_ADDRESS,
  READING,
  readWords,
  REMOVED,
  STAYS_REMOVED,
} from './calendar-words';
import styles from './calendars.module.css';
import ways from '../../ui/components/row-ways.module.css';
import { WaitWords } from '../../ui/components/Waiting';
import { SettingsSection } from './SettingsSection';

/*
 * Settings' "Calendars" (SPEC 4.12; DESIGN 7, "Interviews"): the calendars interviews are read
 * from, each added by its private address and removable, with Undo.
 */

/** What's said under the field: why a calendar wasn't added, with its code where it's an error. */
interface Said {
  words: string;
  code?: string | undefined;
}

type NotAdded = Exclude<Added, { added: CalendarShown }>;

function saidOf(result: NotAdded): Said {
  if ('already' in result) return { words: ALREADY_ADDED };
  if ('full' in result) return { words: AT_MOST };
  switch (result.problem) {
    case 'refused':
      return named(NAMED_ERRORS.calendarRefused, result.site);
    case 'unreached':
      return named(NAMED_ERRORS.calendarUnreached, result.site);
    case 'notCalendar':
      return ERRORS.calendarNotCalendar;
    case 'busyOnly':
      return ERRORS.calendarBusyOnly;
  }
}

/**
 * What a row says in place of when it was read, where its last read in the background failed. A
 * row whose site's OK was taken back asks for it again instead (SPEC 2.7).
 */
const READ_FAILED = {
  unreached: ERRORS.calendarUnreachedLater,
  notCalendar: ERRORS.calendarNoLonger,
  busyOnly: ERRORS.calendarBusyNow,
} as const satisfies Record<Exclude<CalendarProblem, 'refused'>, ErrorEntry>;

/**
 * How often the rows' "Read 5 minutes ago" moves on, and each is read again, for what the
 * background's hourly read made of it.
 */
const TICK = 60_000;

export function CalendarsSetting({
  list,
  add,
  remove,
  restore,
  allow,
  opened = false,
}: Calendars & {
  /**
   * The page was opened for this section (the Interviews page's "add a calendar"): it's brought
   * into view, its heading with the keyboard, once its calendars are read.
   */
  opened?: boolean;
}) {
  const [shown, setShown] = useState<readonly CalendarShown[] | 'unread'>();
  const [typed, setTyped] = useState('');
  // What's in the field now, for after a read: what they've typed since stays.
  const typing = useRef('');
  const [wrong, setWrong] = useState<Said>();
  const [reading, setReading] = useState(false);
  // What adding one found, said once it's added.
  const [added, setAdded] = useState<string>();
  const [unsaved, setUnsaved] = useState(false);
  const [now, setNow] = useState(Date.now);
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  // For the list's next showing: a calendar Undo put back, whose "Remove" takes the focus the
  // toast had, and one just added or put back, which lands.
  const backAgain = useRef<string | undefined>(undefined);
  const landNext = useRef<string | undefined>(undefined);
  const broughtIn = useRef(false);
  // The site being asked for again and read, and those the browser's prompt said no for.
  const [allowing, setAllowing] = useState<string>();
  /** The site whose "Allow" wasn't kept, at the last press. */
  const [unallowed, setUnallowed] = useState<string>();
  const [refusedAgain, setRefusedAgain] = useState<ReadonlySet<string>>(new Set());
  const lines = useId();
  const arrives = useGlide();

  useEffect(() => {
    if (!opened || shown === undefined || broughtIn.current) return;
    broughtIn.current = true;
    title.current?.scrollIntoView({ block: 'start' });
    title.current?.focus();
  }, [opened, shown]);

  useEffect(() => {
    let live = true;
    list().then(
      (kept) => {
        if (live) setShown(kept);
      },
      () => {
        if (live) setShown('unread');
      },
    );
    const tick = setInterval(() => {
      setNow(Date.now());
      // Only how each row's read went: rows come and go here alone, so a read begun before one
      // is added or removed can't bring it back or take it away.
      list().then(
        (kept) => {
          if (!live) return;
          const latest = new Map(kept.map((calendar) => [calendar.id, calendar]));
          setShown((was) =>
            typeof was === 'object' ? was.map((row) => latest.get(row.id) ?? row) : was,
          );
        },
        (error: unknown) => {
          logger.warn('Calendars: the calendars couldn’t be read again', error);
        },
      );
    }, TICK);
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [list]);

  useEffect(() => {
    const row = (id: string | undefined) =>
      id === undefined
        ? undefined
        : rows.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    row(backAgain.current)?.querySelector('button')?.focus();
    const lands = row(landNext.current);
    backAgain.current = undefined;
    landNext.current = undefined;
    if (lands) void landOnceIn(lands);
  }, [shown]);

  /**
   * Adds the calendar at what's typed. Called straight from the press: the browser asks for the
   * calendar's site only then. The field keeps focus, so the next address can follow.
   */
  const submit = () => {
    if (reading) return;
    form.current?.querySelector('input')?.focus();
    setAdded(undefined);
    const address = addressOf(typed);
    if (address === undefined) {
      setWrong({ words: NOT_AN_ADDRESS });
      return;
    }
    const asked = typed;
    // The fifth takes the field away: the focus goes to the section's title.
    const full = typeof shown === 'object' && shown.length + 1 >= MOST_CALENDARS;
    setWrong(undefined);
    setReading(true);
    add(address)
      .then(
        (result) => {
          if (!('added' in result)) {
            setWrong(saidOf(result));
            return;
          }
          // However long the read took, it comes in as the press's own.
          arrives();
          landNext.current = result.added.id;
          setShown((was) => (typeof was === 'object' ? [...was, result.added] : was));
          if (typing.current === asked) {
            typing.current = '';
            setTyped('');
          }
          setNow(Date.now());
          setAdded(addedWords(result.found));
          if (full) title.current?.focus();
        },
        () => {
          setWrong(ERRORS.settingSaved);
        },
      )
      .finally(() => {
        setReading(false);
      });
  };

  /** Puts a removed calendar back. Called from Undo's press, so the browser can ask again. */
  const putBack = (removed: Removed): Promise<void> =>
    restore(removed).then(
      (restored) => {
        if (restored === 'refused') {
          showToast({
            text: withCode(named(NAMED_ERRORS.calendarRefused, removed.calendar.site)),
          });
          return;
        }
        if (restored === 'full') {
          showToast({ text: STAYS_REMOVED });
          return;
        }
        return list().then(
          (kept) => {
            arrives();
            backAgain.current = removed.calendar.id;
            landNext.current = removed.calendar.id;
            setShown(kept);
          },
          () => {
            setShown('unread');
          },
        );
      },
      () => {
        showToast({
          text: withCode(ERRORS.settingSaved),
          undo: () => putBack(removed),
          back: 'It’s back.',
        });
      },
    );

  /**
   * Asks for a calendar's site again, where its OK was taken back, and reads each calendar on it.
   * Called straight from the press, so the browser can ask. A press while one is under way does
   * nothing: "Allow" isn't disabled meanwhile, as a disabled button loses the focus. Allowed, its
   * "Allow" goes, and the focus moves to its "Remove".
   */
  const allowSite = (calendar: CalendarShown) => {
    if (allowing !== undefined) return;
    const { site } = calendar;
    const asked = allow(site);
    setAllowing(site);
    setUnallowed(undefined);
    asked
      .then(
        (yes) => {
          setRefusedAgain((was) => {
            const now = new Set(was);
            if (yes) now.delete(site);
            else now.add(site);
            return now;
          });
          if (!yes) return;
          return list().then(
            (kept) => {
              backAgain.current = calendar.id;
              setShown(kept);
            },
            () => {
              setShown('unread');
            },
          );
        },
        (error: unknown) => {
          logger.warn('Calendars: a site allowed again wasn’t read', site, error);
          setUnallowed(site);
        },
      )
      .finally(() => {
        setAllowing(undefined);
      });
  };

  /** Under a row's name: when it was read, or why not, or its site asked for again. */
  const lineOf = (calendar: CalendarShown) => {
    if (calendar.missing) return <span className={styles['read']}>{ADDRESS_ELSEWHERE}</span>;
    if (!calendar.allowed) {
      const refused = named(NAMED_ERRORS.calendarStillRefused, calendar.site);
      return (
        // Said as it changes, as the focus stays on "Allow".
        <span role="status" id={`${lines}-${calendar.id}`} className={styles['asking']}>
          {allowing === calendar.site ? (
            <span className={styles['asks']}>
              <WaitWords>{READING}</WaitWords>
            </span>
          ) : unallowed === calendar.site ? (
            <>
              <span className={styles['failed']}>{ERRORS.settingSaved.words}</span>
              <ErrorCode error={ERRORS.settingSaved} step="settings" />
            </>
          ) : refusedAgain.has(calendar.site) ? (
            <>
              <span className={styles['failed']}>{refused.words}</span>
              <ErrorCode error={refused} step="settings" />
            </>
          ) : (
            <span className={styles['asks']}>{allowAgain(calendar.site)}</span>
          )}
        </span>
      );
    }
    // Allowed again in the browser's settings since: when it was last read, till the next read.
    if (calendar.failed === undefined || calendar.failed === 'refused') {
      return <span className={styles['read']}>{readWords(calendar.readAt, now)}</span>;
    }
    return (
      <>
        <span className={styles['failed']}>{READ_FAILED[calendar.failed].words}</span>
        <ErrorCode error={READ_FAILED[calendar.failed]} step="settings" />
      </>
    );
  };

  /**
   * Whether the row's line asks them to remove it, as a restored calendar's and one whose address
   * no longer opens a calendar do: then "Remove" is what's asked, kept in sight as "Allow" is.
   */
  const asksToRemove = (calendar: CalendarShown) =>
    calendar.missing || (calendar.allowed && calendar.failed === 'notCalendar');

  const drop = (calendar: CalendarShown) => {
    setUnsaved(false);
    setAdded(undefined);
    remove(calendar.id).then(
      (removed) => {
        setShown((was) =>
          typeof was === 'object' ? was.filter(({ id }) => id !== calendar.id) : was,
        );
        title.current?.focus();
        if (removed !== undefined) {
          showToast({ text: REMOVED, undo: () => putBack(removed), back: 'It’s back.' });
        }
      },
      () => {
        setUnsaved(true);
      },
    );
  };

  return (
    <SettingsSection
      id="settings-calendars"
      title="Calendars"
      heading={title}
      lead={CALENDARS_LEAD}
    >
      {shown === 'unread' && <Trouble error={ERRORS.settingsRead} step="settings" />}
      {typeof shown === 'object' && (
        <>
          {shown.length > 0 && (
            <ul ref={rows} className={styles['calendars']} aria-label="Your calendars">
              {shown.map((calendar) => (
                <li
                  key={calendar.id}
                  data-id={calendar.id}
                  data-glide
                  data-fades-out
                  className={[styles['calendar'], landed['row'], ways['row']].join(' ')}
                >
                  <div className={styles['what']}>
                    <span className={styles['name']}>{calendar.shown}</span>
                    {lineOf(calendar)}
                  </div>
                  <div className={styles['actions']}>
                    {!calendar.missing && !calendar.allowed && (
                      <Button
                        variant="link"
                        aria-describedby={`${lines}-${calendar.id}`}
                        onPress={() => {
                          allowSite(calendar);
                        }}
                      >
                        {ALLOW}
                      </Button>
                    )}
                    <span className={asksToRemove(calendar) ? undefined : ways['later']}>
                      <Button
                        variant="link"
                        aria-label={`Remove ${calendar.shown}`}
                        onPress={() => {
                          drop(calendar);
                        }}
                      >
                        Remove
                      </Button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {shown.length >= MOST_CALENDARS ? (
            <p data-glide data-fades-out className={shell['sectionText']}>
              {AT_MOST}
            </p>
          ) : (
            <form
              ref={form}
              data-glide
              data-fades-out
              className={styles['add']}
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <div className={styles['field']}>
                <Field
                  label={ADDRESS_LABEL}
                  help={ADDRESS_HELP}
                  value={typed}
                  inputMode="url"
                  autoComplete="off"
                  onChange={(value) => {
                    typing.current = value;
                    setTyped(value);
                    setWrong(undefined);
                    setAdded(undefined);
                  }}
                  {...(wrong === undefined ? {} : { error: wrong.words })}
                />
                {wrong?.code !== undefined && (
                  <ErrorCode error={{ code: wrong.code }} step="settings" />
                )}
                {/* The field's error, read out as it comes, as focus stays in the field. */}
                {wrong !== undefined && (
                  <p role="alert" className={styles['spoken']}>
                    {wrong.words}
                  </p>
                )}
              </div>
              <NeedsInternet>
                <Button variant="secondary" type="submit" isPending={reading} working={READING}>
                  {ADD_CALENDAR}
                </Button>
              </NeedsInternet>
            </form>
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
