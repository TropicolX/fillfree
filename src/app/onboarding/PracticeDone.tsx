import type { ReactNode } from 'react';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Stamp } from '../../ui/components/Stamp';
import desk from './desk.module.css';
import { useEnterToContinue } from './enter';
import { OwnPaper } from './OwnPaper';
import { PRACTICE_EMPLOYER } from './practice';
import { outcomeWords, secondsWords, type PracticeOutcome } from './practice-done';
import styles from './practice-done.module.css';
import { Acts, StepPage } from './StepPage';

/**
 * The practice application as it went, a picture of it over their own paper, with the stamp landing
 * on its corner (SPEC 4.1's big moment).
 */
const Stamped = ({ sent }: { sent: PracticeOutcome['sent'] }) => (
  <div className={`${desk['front'] ?? ''} ${styles['sheet'] ?? ''}`} data-theme="light">
    <span className={styles['employer']}>{PRACTICE_EMPLOYER}</span>
    <span className={styles['job']}>{sent.job}</span>
    {sent.rows.map(({ label, value }) => (
      <span key={label} className={styles['row']}>
        <span className={styles['label']}>{label}</span>
        <span className={styles['value']}>
          <span className={styles['text']}>{value}</span>
        </span>
      </span>
    ))}
    <Stamp className={styles['stamp']} startAt={4} />
  </div>
);

/**
 * Practice done (SPEC 4.1, step 8): the real result of the practice run. How long it took, from
 * "Fill it" to "Submit application", the fields filled from their profile, the answers of theirs
 * that went in, and nothing sent anywhere; then on to "you're set". Without a run to tell of (the
 * page reloaded, or nothing was filled), it says only that the practice is done: every number is
 * real or isn't there.
 */
export function PracticeDone({
  bar,
  own,
  outcome,
  onFinish,
}: {
  bar: ReactNode;
  own: Profile | undefined;
  outcome: PracticeOutcome | undefined;
  onFinish: () => void;
}) {
  useEnterToContinue(onFinish, true);
  const seconds = outcome?.seconds;
  const isTold = outcome !== undefined && seconds !== undefined;
  return (
    <StepPage
      bar={bar}
      title={
        isTold ? (
          <>
            done in{' '}
            <Highlighter size="setup" sweepAt={3}>
              {secondsWords(seconds)}
            </Highlighter>
          </>
        ) : (
          'practice done.'
        )
      }
      lead={isTold ? outcomeWords(outcome) : undefined}
      footer="On a real form it’s the same: fillfree fills it, you check it, then you send it."
      desk={
        <>
          <OwnPaper className={desk['own']} profile={own} />
          {isTold && <Stamped sent={outcome.sent} />}
        </>
      }
    >
      <Acts>
        <Button variant="primary" big onPress={onFinish}>
          Finish setup
        </Button>
      </Acts>
    </StepPage>
  );
}
