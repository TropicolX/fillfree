import { useEffect, useRef, useState } from 'react';
import {
  type KeptInterview,
  type KeptInterviews,
  OWN_STEPS_MOST,
  OWN_WORDS_MOST,
  type OwnStep,
} from '../../calendars/kept-interviews';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { hrefOf } from '../router';
import type { ReadyStep } from './get-ready';
import styles from './application.module.css';

/*
 * An interview's "Get ready", open under its card (DESIGN 7, "Getting ready"): a box for each
 * step in its order, then their own, a ticked one staying where it is; "What you told them" and
 * "Stories" at the right of the steps they're for; then "Add a step". A change not kept says so
 * under the list: a tick leaves its box as it was, and an add puts its words back.
 */

/** "Get ready" on a card: what's ticked, their own steps, and where its links go. */
export interface Ready {
  /** Its steps ticked, by their ids. */
  ticked: readonly string[];
  /** Their own steps, in the order they were added. */
  own: readonly OwnStep[];
  /**
   * "What you told them": the address of its application's page at that part, or, on that page,
   * what brings the part into view.
   */
  told: string | (() => void);
  /** Ticks a step or unticks it, by its id; rejected where that isn't kept. */
  onTick: (step: string, on: boolean) => Promise<unknown>;
  /** Adds a step of their own: its id, or none where it isn't kept. */
  onAdd: (words: string) => Promise<string | undefined>;
}

/** What changes an interview's "Get ready": a tick, and a step of their own added. */
export type Checklist = Pick<KeptInterviews, 'tick' | 'addStep'>;

/** An interview's "Get ready" as its card offers it, its changes made through `checklist`. */
export function readyFor(
  interview: KeptInterview,
  told: Ready['told'],
  checklist: Checklist,
): Ready {
  const { uid } = interview;
  return {
    ticked: interview.ready ?? [],
    own: interview.own ?? [],
    told,
    onTick: (step, on) => checklist.tick(uid, step, on),
    onAdd: (words) => checklist.addStep(uid, words),
  };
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
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  const [words, setWords] = useState('');
  const part = useRef<HTMLDivElement>(null);
  /**
   * An add that fills it: once it shows, whether before the add's answer or after, the last step's
   * box takes focus from the add row it takes away.
   */
  const filling = useRef(false);
  const last = ready.own.length >= OWN_STEPS_MOST ? ready.own.at(-1)?.id : undefined;
  useEffect(() => {
    if (!filling.current || last === undefined) return;
    filling.current = false;
    part.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(last)}"] input`)?.focus();
  });

  const tick = async (step: string, on: boolean) => {
    try {
      await ready.onTick(step, on);
      setFailed(undefined);
    } catch (error) {
      logger.error('Interviews: a step of “Get ready” couldn’t be saved', error);
      setFailed(ERRORS.interviewReadyUnsaved);
    }
  };

  /** Adds what's written, cleared at once for the next; put back where it can't be kept. */
  const add = async () => {
    const written = words.trim();
    if (written === '') return;
    setWords('');
    filling.current = ready.own.length + 1 >= OWN_STEPS_MOST;
    const unkept = (cause: unknown) => {
      filling.current = false;
      logger.error('Interviews: a step of their own couldn’t be added to “Get ready”', cause);
      setFailed(ERRORS.interviewStepUnadded);
      setWords((typed) => (typed === '' ? written : typed));
    };
    let added: string | undefined;
    try {
      added = await ready.onAdd(written);
    } catch (error) {
      unkept(error);
      return;
    }
    if (added === undefined) {
      unkept(new Error('The interview is gone, or keeps as many steps of its own as it can.'));
      return;
    }
    setFailed(undefined);
  };

  const { told } = ready;
  const box = (step: string, words: string) => {
    const on = ready.ticked.includes(step);
    return (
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
    );
  };
  return (
    <div id={id} ref={part} className={styles['ready']}>
      <ul className={styles['stepList']}>
        {steps.map(({ id: step, words }) => (
          <li key={step} data-step={step} className={styles['step']}>
            {box(step, words)}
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
        ))}
        {ready.own.map(({ id: step, words }) => (
          <li key={step} data-step={step} className={styles['step']}>
            {box(step, words)}
          </li>
        ))}
      </ul>
      {ready.own.length >= OWN_STEPS_MOST ? (
        <p className={styles['none']}>An interview keeps up to 20 steps of your own.</p>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Field
            label="Add a step"
            value={words}
            maxLength={OWN_WORDS_MOST}
            onChange={setWords}
            action={
              <Button variant="secondary" type="submit">
                Add
              </Button>
            }
          />
        </form>
      )}
      {failed !== undefined && (
        <Failure error={failed} step="interviews" className={styles['problem']} />
      )}
    </div>
  );
}
