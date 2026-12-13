import { useCallback } from 'react';
import { type KeptInterviews, REMEMBER_MOST } from '../../calendars/kept-interviews';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Field } from '../../ui/components/Field';
import { useKeptAsTyped } from './use-kept-as-typed';
import styles from './application.module.css';

/*
 * "What to remember (optional)" on the card of an interview that's over (DESIGN 7, "After it"):
 * a box as an application's notes is, kept as they type. Where it can't be, their words stay in
 * the box and a line under it says so, with its code, until it's kept. One whose interview has
 * gone meanwhile goes with its card.
 */

export function WhatToRemember({
  uid,
  remember,
  changes,
}: {
  /** Its interview's. */
  uid: string;
  /** What's kept, as the box starts. */
  remember: string;
  changes: Pick<KeptInterviews, 'remember'>;
}) {
  const save = useCallback(
    (words: string) =>
      changes.remember(uid, words).then(
        (kept) => {
          // Its card goes with it, so there's nothing to say, or to try again.
          if (!kept) logger.warn('Interviews: what to remember wasn’t saved, as it’s gone');
          return true;
        },
        (error: unknown) => {
          logger.error('Interviews: what to remember about an interview couldn’t be saved', error);
          return false;
        },
      ),
    [changes, uid],
  );
  const { typed, type, keep, unsaved } = useKeptAsTyped(remember, save);

  return (
    <div className={styles['remember']}>
      <Field
        multiline
        label="What to remember (optional)"
        value={typed}
        maxLength={REMEMBER_MOST}
        {...(unsaved ? {} : { help: 'Saved as you type.' })}
        onChange={type}
        onBlur={keep}
      />
      {unsaved && (
        <Failure
          error={ERRORS.interviewRememberUnsaved}
          step="interviews"
          className={styles['problem']}
        />
      )}
    </div>
  );
}
