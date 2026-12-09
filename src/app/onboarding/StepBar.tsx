import type { ReactNode } from 'react';
import { PanelLogo } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Segments } from '../../ui/components/Progress';
import styles from './step-bar.module.css';
import { NUMBERED_STEPS, segmentOf, segmentsOn, stepWords, type StepId } from './steps';

/**
 * The bar across onboarding's steps 2 to 8 (SPEC 4.1): the logo, where the person is in words over
 * six segments (finished steps filled, this one on the highlighter), and "skip setup". Where the
 * person is sits in the bar's middle, so it stays in one place from step to step. When this
 * step has just been finished, during this visit, its segment fills from the left (SPEC 4.1's
 * medium moment); coming back later shows it done.
 */
export function StepBar({
  step,
  done,
  justFinished = false,
  news,
  onSkip,
  skipWords = 'Skip setup',
}: {
  step: StepId;
  /** The steps the person finished. */
  done: readonly string[];
  /** This step was finished on this visit, so its segment plays the fill. */
  justFinished?: boolean;
  /** News from an earlier step's background work, such as how the resume read went. */
  news?: ReactNode;
  onSkip: () => void;
  /** The way out's words: "Back to settings" when settings opened the step. */
  skipWords?: string;
}) {
  // The finished step is the one the segment stands for: practice done's is the practice run's.
  const segment = segmentOf(step);
  const owner = segment === undefined ? undefined : NUMBERED_STEPS[segment]?.id;
  const filling = justFinished && owner !== undefined && done.includes(owner) ? segment : undefined;
  // Finished on this visit, the step's segment fills and shows done; otherwise it's marked current.
  const states = segmentsOn(step, done).map((state, index) => (index === filling ? 'done' : state));
  return (
    <header className={styles['bar']}>
      <div className={styles['start']}>
        <PanelLogo />
      </div>
      <div className={styles['where']}>
        <span className={styles['words']}>{stepWords(step)}</span>
        <div className={styles['segments']}>
          <Segments states={states} {...(filling === undefined ? {} : { filling })} />
        </div>
      </div>
      <div className={styles['end']}>
        {news}
        <Button variant="link" onPress={onSkip}>
          {skipWords}
        </Button>
      </div>
    </header>
  );
}
