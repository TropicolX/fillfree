import { type ReactNode, useEffect, useState } from 'react';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Stamp } from '../../ui/components/Stamp';
import { useEnterToContinue } from './enter';
import { OwnPaper } from './OwnPaper';
import { Acts, StepPage } from './StepPage';
import { addressOf, type NumberedStep, unfinished, WHAT_FOR } from './steps';
import styles from './you-are-set.module.css';

/** Their first name as they wrote it ("Ada" from "Ada Okafor"), or nothing. */
export const firstNameOf = (fullName: string): string => fullName.trim().split(/\s+/)[0] ?? '';

/** "38 answers saved. You won’t type these again.", or nothing when none are saved. */
export function answersLine(count: number): string {
  if (count === 0) return '';
  return count === 1
    ? '1 answer saved. You won’t type it again.'
    : `${String(count)} answers saved. You won’t type these again.`;
}

/** The button of each step passed over, short enough for its small sheet, which names the step. */
const TAKE_UP: Readonly<Record<NumberedStep['id'], string>> = {
  resume: 'Add it',
  ai: 'Pick one',
  profile: 'Check them',
  answers: 'Answer them',
  pin: 'Pin it',
  practice: 'Watch it',
  'practice-done': 'Watch it',
};

/** What setup made, read whole before it's shown. */
export interface SetRecord {
  /** The AI in use, by its name. */
  ai?: string | undefined;
  /** Every answer saved, what they want next from the practice run among them. */
  answers: number;
  /** The steps finished. */
  done: readonly string[];
}

/** The sheets behind their paper: one for each thing setup made, and nothing for what it didn't. */
const madeOf = ({ ai, answers, done }: SetRecord) => [
  ...(done.includes('practice') ? [{ what: 'A practice form', is: 'Filled' }] : []),
  ...(ai === undefined ? [] : [{ what: 'Your AI', is: ai }]),
  ...(answers > 0 ? [{ what: 'Saved answers', is: String(answers) }] : []),
];

/**
 * Setup's last screen (SPEC 4.1, screen 9): "you're set, Ada.", their own paper in front of what
 * setup made, stamped, and the way on, to the dashboard. Enter goes there too. Each step they
 * passed over is a small blank sheet of its own, with its one button. Their paper and the words are
 * there at once; what setup made comes as it's read. With no resume yet, their paper is blank, not
 * stamped, and it says they're in.
 */
export function YouAreSet({
  bar,
  own,
  isComing = false,
  readRecord,
  onDashboard,
}: {
  bar: ReactNode;
  own: Profile | undefined;
  /** Whether their resume is still being read onto it. */
  isComing?: boolean;
  readRecord: () => Promise<SetRecord>;
  onDashboard: () => void;
}) {
  const [record, setRecord] = useState<SetRecord>();
  useEffect(() => {
    let open = true;
    readRecord().then(
      (read) => {
        if (open) setRecord(read);
      },
      // Unread, nothing's said of what was made or passed over: the way on is still there.
      () => undefined,
    );
    return () => {
      open = false;
    };
  }, [readRecord]);
  useEnterToContinue(onDashboard, true);
  // With no resume there's nothing to fill a form from yet, so it doesn't say they're set.
  const isBlank = own === undefined && !isComing;
  const name = firstNameOf(own?.contact.fullName ?? '');
  const made = record === undefined ? [] : madeOf(record);
  const passed = record === undefined ? [] : unfinished(record.done);
  return (
    <StepPage
      bar={bar}
      title={
        <>
          you’re{' '}
          <Highlighter size="setup" sweepAt={3}>
            {isBlank ? 'in.' : name === '' ? 'set.' : 'set,'}
          </Highlighter>
          {name === '' ? '' : ` ${name}.`}
        </>
      }
      lead={
        isBlank
          ? 'Add your resume when you’re ready, and fillfree fills your forms from it.'
          : record === undefined || record.answers === 0
            ? 'fillfree fills your forms from here on.'
            : answersLine(record.answers)
      }
      footer="On a new site, fillfree asks before it does anything."
      desk={
        <div className={styles['desk']}>
          {made.map(({ what, is }) => (
            <p key={what} className={styles['made']} data-theme="light">
              <b>{what}</b>
              <span>{is}</span>
            </p>
          ))}
          <div className={styles['front']}>
            <OwnPaper className={styles['own']} profile={own} isComing={isComing} />
            {!isBlank && <Stamp className={styles['stamp']} startAt={5} />}
          </div>
        </div>
      }
    >
      <Acts>
        <Button variant="primary" big onPress={onDashboard}>
          Open the dashboard
        </Button>
      </Acts>
      {passed.length > 0 && (
        <section className={styles['passed']} aria-labelledby="passed-over">
          <h2 id="passed-over">Left for later</h2>
          <ul>
            {passed.map(({ id, name: step }) => (
              <li key={id} data-theme="light">
                <h3>{step}</h3>
                <p>{WHAT_FOR[id]}</p>
                <ButtonLink
                  variant="secondary"
                  href={addressOf(id)}
                  aria-label={`${TAKE_UP[id]}: ${step}`}
                >
                  {TAKE_UP[id]}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </StepPage>
  );
}
