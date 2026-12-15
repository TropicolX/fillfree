import type { ReactNode } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { CountUp } from '../../ui/components/CountUp';
import { at, type Stagger } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { Stamp } from '../../ui/components/Stamp';
import { useEnterToContinue } from './enter';
import { PRACTICE_EMPLOYER } from './practice';
import { secondsWords, statWords, type PracticeOutcome } from './practice-done';
import styles from './practice-done.module.css';
import { StepPage } from './StepPage';
import { DOT } from '../../lib/text';

/** One of practice done's numbers, rolling up, with the words that read on from it. */
function Stat({
  count,
  words,
  startAt,
}: {
  count: number;
  words: (count: number) => string;
  startAt: Stagger;
}) {
  return (
    <li className={styles['stat']}>
      {/* The number rolls up and its words follow the number shown ("1 field", then "2 fields");
          unseen in the same place, the words it ends on keep their room, so the line under it
          never rewraps. Screen readers hear it once, with its words. */}
      <CountUp to={count} play startAt={startAt} quick>
        {(shown, number) => (
          <>
            <span aria-hidden="true" className={styles['number']}>
              {number}
            </span>
            <span aria-hidden="true" className={styles['words']}>
              <span>{words(shown)}</span>
              <span className={styles['room']}>{words(count)}</span>
            </span>
          </>
        )}
      </CountUp>
      <span className={styles['spoken']}>{`${String(count)} ${words(count)}`}</span>
    </li>
  );
}

/**
 * The practice application as it went, a picture of it, with the stamp landing on its corner (SPEC
 * 4.1's big moment: "a yellow check tile, scale 1.7 to 1 with a slight turn"). Only a picture:
 * the numbers beside it say what it shows.
 */
function Stamped({ sent }: { sent: PracticeOutcome['sent'] }) {
  return (
    <div className={styles['stamped']} aria-hidden="true">
      <div className={`${styles['sheet'] ?? ''} ${moment['up'] ?? ''}`}>
        <span className={styles['employer']}>
          {PRACTICE_EMPLOYER}
          {DOT}Practice application
        </span>
        <span className={styles['job']}>{sent.job}</span>
        {sent.rows.map(({ label, value }) => (
          <span key={label} className={styles['row']}>
            <span className={styles['label']}>{label}</span>
            <span className={styles['value']}>
              <span className={styles['text']}>{value}</span>
            </span>
          </span>
        ))}
      </div>
      <Stamp className={styles['stamp']} startAt={2} />
    </div>
  );
}

/**
 * Practice done (SPEC 4.1, step 8): the real result of the practice run. How long it took, from
 * "Fill it" to "Submit application", the fields filled from their profile, the answers of theirs
 * that went in, and nothing sent anywhere; then on to "you're set". Without a run to tell of (the
 * page reloaded, or nothing was filled), it says only that the practice is done: every number is
 * real or isn't there.
 */
export function PracticeDone({
  bar,
  outcome,
  onFinish,
}: {
  bar: ReactNode;
  outcome: PracticeOutcome | undefined;
  onFinish: () => void;
}) {
  useEnterToContinue(onFinish, true);
  const seconds = outcome?.seconds;
  return (
    <StepPage
      bar={bar}
      aside={
        outcome === undefined || seconds === undefined ? undefined : <Stamped sent={outcome.sent} />
      }
      // The step's display headline, lowercase (DESIGN 4).
      title={
        seconds === undefined ? (
          'practice done.'
        ) : (
          <>
            done in{' '}
            <Highlighter size="step" sweepAt={0}>
              {secondsWords(seconds)}
            </Highlighter>
          </>
        )
      }
    >
      {outcome !== undefined && seconds !== undefined && (
        <ul className={`${styles['stats'] ?? ''} ${moment['up'] ?? ''}`} {...at(1)}>
          <Stat count={outcome.filled} words={statWords.filled} startAt={1} />
          {outcome.fromYou > 0 && (
            <Stat count={outcome.fromYou} words={statWords.fromYou} startAt={2} />
          )}
          <Stat count={0} words={() => statWords.sent} startAt={3} />
        </ul>
      )}
      <p className={`${styles['line'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
        That’s every application from now on: fillfree fills it, you check it, then you submit.
      </p>
      {/* Everything on it, the way on too, is in by 400 ms. */}
      <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
        <Button variant="primary" onPress={onFinish}>
          Finish setup
        </Button>
      </div>
    </StepPage>
  );
}
