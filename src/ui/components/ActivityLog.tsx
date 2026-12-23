import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './Button';
import moment from './moment.module.css';
import styles from './log.module.css';

export type LogIcon = 'done' | 'attached' | 'writing' | 'looking';

export interface LogEntry {
  id: string;
  icon: LogIcon;
  /**
   * What happened, in plain words ("Filled your email"). Never an element ID such as e12: the code
   * that writes entries describes the field by its label.
   */
  text: string;
  /**
   * What went in or why, where that helps, on its own line under it: an answer quoted as it's
   * written ("“The routes.”"), or a note ("The free AI is used up until 9:00 PM").
   */
  detail?: string;
  /** The time it happened ("14:02"), or "Now" for the step in progress. */
  time: string;
}

const PATHS: Record<Exclude<LogIcon, 'looking'>, string> = {
  done: 'M5 12.5l4.5 4.5L19 7.5',
  attached:
    'M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.3 3.3 0 0 1 4.7 4.7L10.2 17.7a1.7 1.7 0 0 1-2.4-2.4L15.5 7.6',
  writing: 'M4 20h4L19 9l-4-4L4 16v4z',
};

/** The three dots of a wait on the person's AI, breathing one after another while it lasts. */
const DOTS = [5, 12, 19];

/**
 * What fillfree did, newest last, with the step in progress marked "Now". With `rise`, for a run
 * the person is watching, each entry rises in as it arrives (SPEC 4.1's moments). `folded`, it
 * shows only the newest, with "Show all" at its end where its time was, for when something else
 * needs the room (the practice panel's card, waiting on the person): what fillfree did last stays
 * in view, and the rest is a press away. It gives no count: under "Filled 9 of 10 fields.", a
 * count of lines read as a count of fields. A time shows only where it isn't the line above's, so
 * a run's lines, all in one minute, show it once (DESIGN 7, "The panel's working views are calm");
 * the rest keep it for a screen reader, as a line read alone has no line above it.
 */
export function ActivityLog({
  entries,
  label = 'What fillfree did',
  rise = false,
  folded = false,
  follow = false,
}: {
  entries: readonly LogEntry[];
  label?: string;
  rise?: boolean;
  folded?: boolean;
  /**
   * While a run goes on: keeps the newest line in view as the log grows past the panel's foot,
   * unless they've scrolled away from it.
   */
  follow?: boolean;
}) {
  const list = useId();
  const [open, setOpen] = useState(false);
  const folds = folded && entries.length > 1;
  const last = entries.at(-1);
  const lines = useRef<HTMLOListElement>(null);
  // The line that was the newest, as it was drawn: where they're looking, if it's in view.
  const watched = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const newest = lines.current?.lastElementChild ?? null;
    const was =
      watched.current?.isConnected === true ? watched.current : newest?.previousElementSibling;
    watched.current = newest;
    if (!follow || newest === null) return;
    const seen = was == null || was.getBoundingClientRect().top < window.innerHeight;
    if (seen) newest.scrollIntoView({ block: 'nearest' });
  }, [follow, last?.id]);
  return (
    <ol ref={lines} id={list} className={styles['log']} aria-label={label}>
      {/* Folded, the others stay on the page, hidden, so none rises in again when they're shown:
          an entry rises in once, as it arrives. */}
      {entries.map((entry, index) => (
        <li
          key={entry.id}
          className={`${styles['entry'] ?? ''} ${rise ? (moment['up'] ?? '') : ''}`}
          data-now={entry.time === 'Now' ? '' : undefined}
          data-folded={folds && !open && entry !== last ? '' : undefined}
        >
          <svg className={styles['icon']} viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
            {entry.icon === 'looking' ? (
              DOTS.map((x) => <circle key={x} className={styles['dot']} cx={x} cy="12" r="2.5" />)
            ) : (
              <path d={PATHS[entry.icon]} strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
          <span className={styles['text']}>
            {entry.text}
            {/* On its own line, and a space before it, so the two never run on when read as text. */}
            {entry.detail !== undefined && (
              <>
                {' '}
                <span className={styles['detail']}>{entry.detail}</span>
              </>
            )}
          </span>{' '}
          {folds && entry === last ? (
            <span className={styles['more']}>
              <Button
                variant="link"
                aria-expanded={open}
                aria-controls={list}
                onPress={() => {
                  setOpen(!open);
                }}
              >
                {open ? 'Show less' : 'Show all'}
              </Button>
            </span>
          ) : (
            <span
              className={styles['time']}
              data-same={entries[index - 1]?.time === entry.time ? '' : undefined}
            >
              {entry.time}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
