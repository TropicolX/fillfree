import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import {
  type KeptInterview,
  type KeptInterviews,
  OWN_STEPS_MOST,
  OWN_WORDS_MOST,
  type OwnStep,
  type TakenStep,
} from '../../calendars/kept-interviews';
import { ERRORS, withCode, type ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { showToast } from '../../ui/components/Toast';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import { hrefOf } from '../router';
import { EditMenu } from './EditMenu';
import type { ReadyStep } from './get-ready';
import { type OwnDraft, OwnStepEdit } from './OwnStepEdit';
import { STEP_MISSING } from './step-missing';
import styles from './application.module.css';

/*
 * An interview's "Get ready", open under its card (DESIGN 7, "Getting ready"): a box for each
 * step in its order, then their own, each with its menu, a ticked one staying where it is; "What
 * you told them" and "Stories" at the right of the steps they're for; then "Add a step". A change
 * not kept says so under the list: a tick leaves its box as it was, an add puts its words back,
 * and an edit opens again with what was written.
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
  /** Changes a step of their own's words: false where it's gone meanwhile. */
  onEdit: (step: string, words: string) => Promise<boolean>;
  /** Takes a step of their own off: what was taken, or none where it's gone already. */
  onDelete: (step: string) => Promise<TakenStep | undefined>;
  /** Puts a step taken off back as it was. */
  onRestore: (taken: TakenStep) => Promise<boolean>;
}

/** What changes an interview's "Get ready": a tick, and their own steps added, edited, deleted. */
export type Checklist = Pick<
  KeptInterviews,
  'tick' | 'addStep' | 'editStep' | 'deleteStep' | 'restoreStep'
>;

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
    onEdit: (step, words) => checklist.editStep(uid, step, words),
    onDelete: (step) => checklist.deleteStep(uid, step),
    onRestore: (taken) => checklist.restoreStep(taken),
  };
}

/** Where focus goes once their steps show a change: a step's box, or "Add a step" without one. */
interface Follow {
  /** Whether their steps shown have the change yet. */
  shows: (own: readonly OwnStep[]) => boolean;
  /** The step whose box takes focus, by its id. */
  to: (own: readonly OwnStep[]) => string | undefined;
}

const has = (own: readonly OwnStep[], step: string) => own.some(({ id }) => id === step);

export function GetReady({
  id,
  steps,
  ready,
  onWork,
}: {
  /** Its list's id, which its toggle controls. */
  id: string;
  steps: readonly ReadyStep[];
  ready: Ready;
  /** Told as they start on it: focus comes to a step, a link in one, or "Add a step". */
  onWork: () => void;
}) {
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  const [words, setWords] = useState('');
  /** They pressed "Add" with nothing written: what goes there is said, and it's theirs to write. */
  const [missing, setMissing] = useState(false);
  /** The step of their own being edited, and what's written in it. */
  const [editing, setEditing] = useState<OwnDraft | undefined>(undefined);
  const part = useRef<HTMLDivElement>(null);
  const follow = useRef<Follow | undefined>(undefined);
  // Heard here, not as a handler on the element: a plain box takes none (jsx-a11y).
  useEffect(() => {
    const element = part.current;
    element?.addEventListener('focusin', onWork);
    return () => {
      element?.removeEventListener('focusin', onWork);
    };
  }, [onWork]);

  const boxOf = (step: string) =>
    part.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(step)}"] input`);
  const field = () => part.current?.querySelector<HTMLElement>('[data-adding] textarea');
  // Once the steps show it, whether before a change's answer or after.
  useLayoutEffect(() => {
    const want = follow.current;
    if (want?.shows(ready.own) !== true) return;
    follow.current = undefined;
    const to = want.to(ready.own);
    focusOnceReachable((to === undefined ? undefined : boxOf(to)) ?? field());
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

  /**
   * Adds what's written, cleared at once for the next; put back where it can't be kept. One that
   * fills it takes "Add a step" away, so the step it added takes focus.
   */
  const add = async () => {
    const written = words.trim();
    if (written === '') {
      setMissing(true);
      field()?.focus();
      return;
    }
    setWords('');
    if (ready.own.length + 1 >= OWN_STEPS_MOST) {
      follow.current = {
        shows: (own) => own.length >= OWN_STEPS_MOST,
        to: (own) => own.at(-1)?.id,
      };
    }
    const unkept = (cause: unknown) => {
      follow.current = undefined;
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

  /** Closes an edit, focus going back to its step's box. */
  const close = (step: string) => {
    follow.current = { shows: () => true, to: () => step };
    setEditing(undefined);
  };

  /**
   * Keeps an edit, closed at once; where it can't be kept, it opens again with what was written.
   * Saved with nothing changed, it only closes.
   */
  const save = async (step: OwnStep, draft: OwnDraft) => {
    const written = draft.words.trim();
    if (written === '') {
      setEditing({ ...draft, error: STEP_MISSING });
      return;
    }
    if (written === step.words) {
      close(step.id);
      return;
    }
    follow.current = {
      shows: (own) => own.find(({ id }) => id === step.id)?.words !== step.words,
      to: () => step.id,
    };
    setEditing(undefined);
    try {
      // False where it's gone meanwhile, as from another tab: the list reads it gone.
      await ready.onEdit(step.id, written);
    } catch (error) {
      logger.error('Interviews: a step of their own in “Get ready” couldn’t be changed', error);
      follow.current = undefined;
      setFailed(ERRORS.interviewStepUnchanged);
      setEditing((open) => open ?? { id: step.id, words: draft.words });
      return;
    }
    setFailed(undefined);
  };

  /**
   * Takes a step of their own off, focus going to the one that takes its place, with a toast whose
   * "Undo" puts it back where it stood. Where it can't be put back, the toast says so, and its
   * "Undo" tries again.
   */
  const remove = async (step: OwnStep) => {
    const place = ready.own.indexOf(step);
    const instead = (ready.own[place + 1] ?? ready.own[place - 1])?.id;
    follow.current = {
      shows: (own) => !has(own, step.id),
      to: () => instead,
    };
    let taken: TakenStep | undefined;
    try {
      taken = await ready.onDelete(step.id);
    } catch (error) {
      logger.error('Interviews: a step of their own in “Get ready” couldn’t be deleted', error);
      follow.current = undefined;
      setFailed(ERRORS.interviewStepUndeleted);
      return;
    }
    setFailed(undefined);
    // Gone already, as from another tab: the list reads it gone, with nothing to put back.
    if (taken === undefined) return;
    const back = taken;
    const undo = async () => {
      follow.current = { shows: (own) => has(own, step.id), to: () => step.id };
      try {
        // False where the interview is gone, has it again, or is full meanwhile.
        if (await ready.onRestore(back)) return;
        follow.current = undefined;
        return false;
      } catch (error) {
        logger.error(
          'Interviews: a deleted step of their own in “Get ready” couldn’t be put back',
          error,
        );
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.interviewStepUnreturned), undo, back: 'It’s back.' });
      }
    };
    showToast({ text: 'Step deleted.', undo, back: 'It’s back.' });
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
        {ready.own.map((step) =>
          editing?.id === step.id ? (
            <OwnStepEdit
              key={step.id}
              draft={editing}
              onChange={(next) => {
                setEditing({ id: step.id, words: next });
              }}
              onSave={() => void save(step, editing)}
              onCancel={() => {
                close(step.id);
              }}
            />
          ) : (
            <li key={step.id} data-step={step.id} className={styles['step']}>
              {box(step.id, step.words)}
              <EditMenu
                named={step.words}
                onEdit={() => {
                  setEditing({ id: step.id, words: step.words });
                }}
                onDelete={() => void remove(step)}
              />
            </li>
          ),
        )}
      </ul>
      {ready.own.length >= OWN_STEPS_MOST ? (
        <p className={styles['none']}>An interview keeps up to 20 steps of your own.</p>
      ) : (
        <form
          noValidate
          data-adding
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Field
            label="Add a step"
            grows
            value={words}
            maxLength={OWN_WORDS_MOST}
            onChange={(next) => {
              setWords(next);
              setMissing(false);
            }}
            {...(missing && { error: STEP_MISSING })}
            action={
              <Button variant="secondary" type="submit">
                Add
              </Button>
            }
          />
          {/* Read out as it comes, as the focus can have been there already. */}
          {missing && <VisuallyHidden role="alert">{STEP_MISSING}</VisuallyHidden>}
        </form>
      )}
      {failed !== undefined && (
        <Failure error={failed} step="interviews" className={styles['problem']} />
      )}
    </div>
  );
}
