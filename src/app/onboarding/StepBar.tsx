import { useState } from 'react';
import { PanelLogo } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { SetupFields } from './SetupFields';
import styles from './step-bar.module.css';
import { NUMBERED_STEPS, segmentOf, segmentsOn, stepWords, type StepId } from './steps';

/**
 * The bar across setup's steps (SPEC 4.1): the logo, how far they are as six fields with the step's
 * name under them, and the ways out: back a step, and out of setup. How far they are sits in the
 * bar's middle, so it stays in one place from step to step. A step just finished, on this visit,
 * fills the rest of its field; coming back later shows it done.
 */
export function StepBar({
  step,
  done,
  justFinished = false,
  onBack,
  onSkip,
  skipWords = 'Skip setup',
}: {
  step: StepId;
  /** The steps the person finished. */
  done: readonly string[];
  /** This step was finished on this visit, so its field fills. */
  justFinished?: boolean;
  /** Back to the step before; none on a visit from the dashboard, whose way out is the way back. */
  onBack?: (() => void) | undefined;
  /** Leaves setup, once where they got to is kept; none once it's all done. */
  onSkip?: (() => unknown) | undefined;
  /** The way out's words: "Back to settings" when settings opened the step. */
  skipWords?: string;
}) {
  const [leaving, setLeaving] = useState(false);
  // The finished step is the one the field stands for: practice done's is the practice form's.
  const segment = segmentOf(step);
  const owner = segment === undefined ? undefined : NUMBERED_STEPS[segment]?.id;
  const filling = justFinished && owner !== undefined && done.includes(owner) ? segment : undefined;
  const states = segmentsOn(step, done).map((state, index) => (index === filling ? 'done' : state));
  return (
    <header className={styles['bar']}>
      <div className={styles['start']}>
        <PanelLogo wall />
      </div>
      <div className={styles['where']}>
        <SetupFields states={states} filling={filling} />
        <span>{stepWords(step)}</span>
      </div>
      <div className={styles['end']}>
        {onBack !== undefined && (
          <Button variant="link" big onPress={onBack}>
            Back
          </Button>
        )}
        {onSkip !== undefined && (
          <Button
            variant="link"
            big
            isPending={leaving}
            working="Saving where you got to"
            onPress={() => {
              setLeaving(true);
              void Promise.resolve(onSkip()).finally(() => {
                setLeaving(false);
              });
            }}
          >
            {skipWords}
          </Button>
        )}
      </div>
    </header>
  );
}
