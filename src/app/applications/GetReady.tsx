import { useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { hrefOf } from '../router';
import type { ReadyStep, ReadyStepId } from './get-ready';
import styles from './application.module.css';

/*
 * An interview's "Get ready", open under its card (DESIGN 7, "Getting ready"): a box for each
 * step in its order, a ticked one staying where it is; "What you told them" and "Stories" at the
 * right of the steps they're for. A tick not kept leaves its box as it was and says so under the
 * list.
 */

/** "Get ready" on a card: what's ticked, and where its links go. */
export interface Ready {
  /** Its steps ticked, by their ids. */
  ticked: readonly string[];
  /**
   * "What you told them": the address of its application's page at that part, or, on that page,
   * what brings the part into view.
   */
  told: string | (() => void);
  /** Ticks a step or unticks it; rejected where that isn't kept. */
  onTick: (step: ReadyStepId, on: boolean) => Promise<unknown>;
}

export function GetReady({
  id,
  steps,
  ready,
}: {
  /** Its list's id, which its toggle controls. */
  id: string;
  steps: readonly ReadyStep[];
  ready: Ready;
}) {
  const [failed, setFailed] = useState(false);
  const tick = async (step: ReadyStepId, on: boolean) => {
    try {
      await ready.onTick(step, on);
      setFailed(false);
    } catch (error) {
      logger.error('Interviews: a step of “Get ready” couldn’t be saved', error);
      setFailed(true);
    }
  };
  const { told } = ready;
  return (
    <div id={id} className={styles['ready']}>
      <ul className={styles['stepList']}>
        {steps.map(({ id: step, words }) => {
          const on = ready.ticked.includes(step);
          return (
            <li key={step} className={styles['step']}>
              <Checkbox
                long
                // Shown as kept: a tick not kept leaves it as it was.
                isSelected={on}
                onChange={(next) => {
                  void tick(step, next);
                }}
              >
                <span className={on ? styles['ticked'] : styles['stepWords']}>{words}</span>
              </Checkbox>
              {step === 'sent' &&
                (typeof told === 'string' ? (
                  <ButtonLink variant="link" href={told}>
                    What you told them
                  </ButtonLink>
                ) : (
                  <Button variant="link" onPress={told}>
                    What you told them
                  </Button>
                ))}
              {step === 'stories' && (
                <ButtonLink variant="link" href={hrefOf('stories')}>
                  Stories
                </ButtonLink>
              )}
            </li>
          );
        })}
      </ul>
      {failed && (
        <Failure
          error={ERRORS.interviewReadyUnsaved}
          step="interviews"
          className={styles['problem']}
        />
      )}
    </div>
  );
}
