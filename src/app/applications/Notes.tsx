import { useCallback, useContext } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_NOTES } from '../../tracker/record';
import { Field } from '../../ui/components/Field';
import type { ApplicationChanges } from './application-changes';
import { useKeptAsTyped } from './use-kept-as-typed';
import styles from './application.module.css';

/*
 * What the person writes about an application, on its page: one box, as tall as their words up
 * to 60% of the window, then scrolling. What they type is kept a second after they stop, and at
 * once as they leave the box, as the page is hidden, and as they leave the page. Where it can't
 * be, their words stay in the box and a line under it says so, with its code, until it's kept.
 */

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
  const shown = useContext(ShownAt);
  const save = useCallback(
    (words: string) =>
      changes.note(id, words).then(
        (kept) => {
          if (!kept) logger.error('Applications: notes weren’t saved, as the application is gone');
          return kept;
        },
        (error: unknown) => {
          logger.error('Applications: an application’s notes couldn’t be saved', error);
          return false;
        },
      ),
    [changes, id],
  );
  const { typed, type, keep, unsaved } = useKeptAsTyped(notes, save);

  return (
    <>
      <Field
        multiline
        aria-labelledby={labelledBy}
        value={typed}
        maxLength={MOST_NOTES}
        {...(unsaved ? {} : { help: 'Saved as you type.' })}
        onChange={type}
        onBlur={keep}
      />
      {unsaved && (
        <Failure error={ERRORS.applicationUnsaved} className={styles['problem']} {...shown} />
      )}
    </>
  );
}
