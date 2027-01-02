import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/components/Button';
import { ERRORS, type ErrorEntry } from './errors';
import { ErrorCode, type Shown } from './Failure';
import styles from './failure.module.css';
import { useInSight } from './in-sight';
import { MakeRoom } from './MakeRoom';

/**
 * Under something that saves as it's picked, and didn't (DESIGN.md section 6, "Saved"): "Not
 * saved.", with "Try again" beside it, which saves the same again. What they picked stays picked
 * over it, and this stays till it's kept, so the keyboard keeps its place on a second failure.
 */
export function NotSaved({
  again,
  error = ERRORS.answerUnsaved,
  ...shown
}: Shown & {
  /** Saves it again, and resolves once that's over, kept or not. */
  again: () => Promise<unknown>;
  error?: ErrorEntry;
}) {
  const [going, setGoing] = useState(false);
  // A try that fails again says what there is to say of room afresh, not that there's some now.
  const [tries, setTries] = useState(0);
  const here = useRef(true);
  const whole = useRef<HTMLDivElement>(null);
  useInSight(whole);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return (
    <div ref={whole} className={styles['failure']}>
      <p className={styles['unsaved']}>
        <b role="alert" className={styles['first']}>
          Not saved.
        </b>
        <Button
          variant="link"
          inLine
          isPending={going}
          onPress={() => {
            setGoing(true);
            void again().finally(() => {
              if (!here.current) return;
              setGoing(false);
              setTries((count) => count + 1);
            });
          }}
        >
          Try again
        </Button>
      </p>
      <MakeRoom key={tries} code={error.code} {...shown} />
      <ErrorCode error={error} {...shown} />
    </div>
  );
}
