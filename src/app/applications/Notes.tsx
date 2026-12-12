import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_NOTES } from '../../tracker/record';
import { Field } from '../../ui/components/Field';
import type { ApplicationChanges } from './application-changes';
import styles from './application.module.css';

/*
 * What the person writes about an application, on its page: one box, as tall as their words up
 * to 60% of the window, then scrolling. What they type is kept a second after they stop, and at
 * once as they leave the box, as the page is hidden, and as they leave the page. Where it can't
 * be, their words stay in the box and a line under it says so, with its code, until it's kept.
 */

/** How long after the last key their notes are kept, in milliseconds. */
export const KEEP_AFTER = 1_000;

export function Notes({
  id,
  notes,
  changes,
  labelledBy,
}: {
  id: string;
  /** What's kept, as the box starts. */
  notes: string;
  changes: Pick<ApplicationChanges, 'note'>;
  /** The part's title, which names the box. */
  labelledBy: string;
}) {
  const [typed, setTyped] = useState(notes);
  const [unsaved, setUnsaved] = useState(false);
  const shown = useContext(ShownAt);
  /** What's typed and not yet kept, waiting for the keys to stop. */
  const waiting = useRef<{ notes: string; timer: number } | undefined>(undefined);
  /** How many saves were asked for, so only the last one's ending is said. */
  const asked = useRef(0);

  const keep = useCallback(() => {
    const now = waiting.current;
    if (now === undefined) return;
    clearTimeout(now.timer);
    waiting.current = undefined;
    asked.current += 1;
    const mine = asked.current;
    void changes
      .note(id, now.notes)
      .then(
        (kept) => {
          if (!kept) logger.error('Applications: notes weren’t saved, as the application is gone');
          return kept;
        },
        (error: unknown) => {
          logger.error('Applications: an application’s notes couldn’t be saved', error);
          return false;
        },
      )
      .then((kept) => {
        if (mine !== asked.current) return;
        setUnsaved(!kept);
        // Tried again as they leave the box or the page, unless they've typed more since.
        if (!kept) waiting.current ??= { notes: now.notes, timer: 0 };
      });
  }, [changes, id]);

  // Kept at once as the page is hidden, which may be the last it runs, and as it's left.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      keep();
    };
  }, [keep]);

  return (
    <>
      <Field
        multiline
        aria-labelledby={labelledBy}
        value={typed}
        maxLength={MOST_NOTES}
        {...(unsaved ? {} : { help: 'Saved as you type.' })}
        onChange={(value) => {
          setTyped(value);
          if (waiting.current !== undefined) clearTimeout(waiting.current.timer);
          waiting.current = { notes: value, timer: window.setTimeout(keep, KEEP_AFTER) };
        }}
        onBlur={keep}
      />
      {unsaved && (
        <Failure error={ERRORS.applicationUnsaved} className={styles['problem']} {...shown} />
      )}
    </>
  );
}
