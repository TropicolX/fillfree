import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { ERRORS, withCode, type ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_STEPS, type Step } from '../../tracker/record';
import type { Taken } from '../../tracker/records-repository';
import { Button } from '../../ui/components/Button';
import { DateField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { showToast } from '../../ui/components/Toast';
import { focusOnceReachable } from '../../ui/focus-once-reachable';
import { useGlide } from '../../ui/components/Glide';
import type { ApplicationChanges } from './application-changes';
import { GoneQuiet, type Quiet } from './GoneQuiet';
import { useHeld } from './held';
import { listOf, WORDS_MOST } from './next-steps';
import { StepEdit, StepRow, type StepDraft } from './StepRow';
import styles from './application.module.css';
import { STEP_MISSING } from './step-missing';

/*
 * What's left to do on an application, on its page: each step a checkbox with its day under it,
 * what's left first; under them a row to add one, its day optional; and last, ticked ones under a
 * disclosure, closed as the page opens. A step ticked stays where it is a moment, ticked, then goes
 * under what's done with a toast and "Undo". Each step's menu edits it in its row's place, or deletes
 * it with a toast and "Undo"; an edit whose step goes, as in another tab, shows last in what's
 * left and is kept as a new one. Each change is kept as it's made, and one that can't be leaves
 * the page as it was and says so under the part, with its code. Focus follows a step to where it
 * shows; where it no longer shows, it goes to the step that took its place, else the add row,
 * else what's done's toggle.
 */

/** The step being edited, and what's written in it. */
type Editing = StepDraft & { id: string };

/** A step's change, for focus to follow once the page shows it. */
interface Follow {
  id: string;
  /** Whether the steps shown have the change yet. */
  shows: (steps: readonly Step[]) => boolean;
  /** Where focus goes where the step no longer shows: the step that took its place. */
  instead?: string | undefined;
}

/** The step that takes a step's place in its list, where it leaves it. */
const placeOf = (step: Step, from: readonly Step[]) => {
  const place = from.indexOf(step);
  return (from[place + 1] ?? from[place - 1])?.id;
};

const has = (steps: readonly Step[], id: string) => steps.some((each) => each.id === id);

/** What the store keeping nothing means: a step changed that it no longer has, or no record. */
const STEP_GONE = 'The step is gone from the application, or the application from the tracker.';
/** What the store adding nothing means: a full list throws, so only the record can be gone. */
const APPLICATION_GONE = 'The application is gone from the tracker.';

export function NextSteps({
  id,
  steps,
  changes,
  now,
  coming = false,
  quiet,
}: {
  id: string;
  steps: readonly Step[];
  changes: Pick<ApplicationChanges, 'add' | 'replace' | 'take' | 'giveBack'>;
  now: number;
  /** Whether an interview's coming, which is what's next where there's no step. */
  coming?: boolean;
  /** Where it's gone quiet, what to do about it, which is what's next where there's no step. */
  quiet?: Quiet | undefined;
}) {
  const shown = useContext(ShownAt);
  // Each step ticked a moment ago, as it was: shown in its place among what's left, ticked.
  // Unticked in its moment, it stays there until the list has it unticked too.
  const { held, hold, keep, release } = useHeld<Step>(
    (id) => steps.find((each) => each.id === id)?.doneAt === undefined,
  );
  const { todo, done } = listOf(steps.map((each) => held.get(each.id)?.shown ?? each));
  const [open, setOpen] = useState(false);
  /** What couldn't be kept, said under the part: a change, or a delete. */
  const [failed, setFailed] = useState<ErrorEntry | undefined>(undefined);
  const [words, setWords] = useState('');
  /** They pressed "Add" with nothing written: what goes there is said, and it's theirs to write. */
  const [missing, setMissing] = useState(false);
  const [due, setDue] = useState('');
  /** The step being edited, and what's written in it. */
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  const part = useRef<HTMLDivElement>(null);
  const panel = useId();
  const follow = useRef<Follow | undefined>(undefined);
  useGlide();

  const boxOf = (step: string) =>
    part.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(step)}"] input`);
  const field = () => part.current?.querySelector<HTMLElement>('[data-adding] textarea');
  /** What's done's toggle, there once a step is ticked: where focus goes with no add row. */
  const doneToggle = () => part.current?.querySelector<HTMLElement>('[data-done] button');

  useLayoutEffect(() => {
    const want = follow.current;
    if (want?.shows(steps) !== true) return;
    follow.current = undefined;
    focusOnceReachable(
      boxOf(want.id) ??
        (want.instead === undefined ? undefined : boxOf(want.instead)) ??
        field() ??
        doneToggle(),
    );
  });

  /**
   * Whether a change was kept, said under the part where it wasn't, and logged with why: what was
   * thrown, or what the store keeping nothing means for it, `gone`.
   */
  const kept = async (
    saving: Promise<unknown>,
    log: (cause: unknown) => void,
    gone: string,
  ): Promise<boolean> => {
    let result: unknown;
    try {
      result = await saving;
    } catch (error) {
      log(error);
      setFailed(ERRORS.stepUnsaved);
      return false;
    }
    const none = result === false || result === undefined;
    if (none) log(new Error(gone));
    setFailed(none ? ERRORS.stepUnsaved : undefined);
    return !none;
  };

  /**
   * Ticks a step, kept at once: it stays where it is a moment, ticked, then goes under what's done
   * with a toast whose "Undo" puts it back, focus going on where it was on its box. Unticked in
   * its moment, it stays; unticked once done, it goes back among what's left.
   */
  const tick = (step: Step, on: boolean, at: number, from: readonly Step[]) => {
    const { doneAt: _doneAt, ...rest } = step;
    // Unticked in its moment, it stays where it is while that's kept.
    const unticked = !on && held.has(step.id) ? keep(step.id, rest) : undefined;
    follow.current = {
      id: step.id,
      shows: (list) => {
        const moved = list.find((each) => each.id === step.id);
        return moved === undefined || (moved.doneAt !== undefined) === on;
      },
      instead: placeOf(step, from),
    };
    // Said once it's both kept and gone from where it was.
    let left = false;
    let saved = false;
    const undo = async () => {
      release(step.id);
      follow.current = {
        id: step.id,
        shows: (list) => list.find((each) => each.id === step.id)?.doneAt === undefined,
      };
      let back = false;
      try {
        back = await changes.replace(id, 'steps', rest);
        if (!back) logger.error('Applications: a next step to untick is gone');
      } catch (error) {
        logger.error('Applications: a ticked next step couldn’t be unticked', error);
      }
      if (back) return;
      follow.current = undefined;
      showToast({ text: withCode(ERRORS.stepUnsaved), undo });
    };
    const say = () => {
      if (left && saved) showToast({ text: 'Next step done.', undo });
    };
    if (on) {
      hold(step.id, rest, () => {
        left = true;
        // Focus that's still on its box goes to the step in its place, as it leaves.
        const box = boxOf(step.id) ?? undefined;
        if (box !== undefined && box === document.activeElement) {
          const row = box.closest('li');
          const next = row?.nextElementSibling ?? row?.previousElementSibling;
          follow.current = {
            id: step.id,
            shows: () => true,
            instead: next?.getAttribute('data-step') ?? undefined,
          };
        }
        say();
      });
    }
    void kept(
      changes.replace(id, 'steps', on ? { ...rest, doneAt: at } : rest),
      (cause) => {
        if (on) logger.error('Applications: a next step couldn’t be ticked', cause);
        else logger.error('Applications: a next step couldn’t be unticked', cause);
      },
      STEP_GONE,
    ).then((stored) => {
      unticked?.(stored);
      if (!stored) {
        follow.current = undefined;
        // Unticked in its moment, only its own keep goes: it may be ticked again since.
        if (unticked === undefined) release(step.id);
        return;
      }
      saved = true;
      if (on) say();
    });
  };

  const add = () => {
    const written = words.trim();
    if (written === '') {
      setMissing(true);
      part.current?.querySelector<HTMLElement>('[data-adding] textarea')?.focus();
      return;
    }
    const day = due;
    // Cleared at once for the next; put back where it can't be kept, unless more was written.
    setWords('');
    setDue('');
    void kept(
      changes.add(id, 'steps', {
        words: written,
        ...(day === '' ? {} : { due: day }),
        at: Date.now(),
      }),
      (cause) => {
        logger.error('Applications: a next step couldn’t be added', cause);
      },
      APPLICATION_GONE,
    ).then((saved) => {
      if (saved) return;
      setWords((typed) => (typed === '' ? written : typed));
      setDue((typed) => (typed === '' ? day : typed));
    });
  };

  /** Closes a step's edit, focus going back to its box, or the add row where it's gone. */
  const close = (step: string) => {
    follow.current = { id: step, shows: () => true };
    setEditing(undefined);
  };

  /**
   * Keeps a step's edit, closed at once; where it can't be kept, it opens again with what was
   * written. Saved with nothing changed, it only closes; with its step gone, it's added.
   */
  const save = (step: Step | undefined, draft: Editing) => {
    const written = draft.words.trim();
    if (written === '') {
      setEditing({ ...draft, error: STEP_MISSING });
      return;
    }
    const day = draft.due;
    if (step === undefined) {
      addInstead(draft, written);
      return;
    }
    if (written === step.words && day === (step.due ?? '')) {
      close(step.id);
      return;
    }
    follow.current = {
      id: step.id,
      shows: (list) => {
        const changed = list.find((each) => each.id === step.id);
        return changed === undefined || (changed.words === written && (changed.due ?? '') === day);
      },
    };
    setEditing(undefined);
    const { due: _due, ...rest } = step;
    void kept(
      changes.replace(id, 'steps', {
        ...rest,
        words: written,
        ...(day === '' ? {} : { due: day }),
      }),
      (cause) => {
        logger.error('Applications: a next step couldn’t be changed', cause);
      },
      STEP_GONE,
    ).then((saved) => {
      if (saved) return;
      follow.current = undefined;
      setEditing((open) => open ?? { id: step.id, words: draft.words, due: day });
    });
  };

  /** Keeps an edit whose step is gone as a new step, focus going to the add row. */
  const addInstead = (draft: Editing, written: string) => {
    const day = draft.due;
    close(draft.id);
    void kept(
      changes.add(id, 'steps', {
        words: written,
        ...(day === '' ? {} : { due: day }),
        at: Date.now(),
      }),
      (cause) => {
        logger.error('Applications: a next step couldn’t be added', cause);
      },
      APPLICATION_GONE,
    ).then((saved) => {
      if (saved) return;
      follow.current = undefined;
      setEditing((open) => open ?? { id: draft.id, words: draft.words, due: day });
    });
  };

  /**
   * Takes a step off, with a toast whose "Undo" gives it back where it stood. Where it can't be
   * given back, the toast says so, and its "Undo" tries again.
   */
  const remove = async (step: Step, from: readonly Step[]) => {
    release(step.id);
    follow.current = {
      id: step.id,
      shows: (list) => !has(list, step.id),
      instead: placeOf(step, from),
    };
    let taken: Taken<'steps'> | undefined;
    try {
      taken = await changes.take(id, 'steps', step.id);
    } catch (error) {
      logger.error('Applications: a next step couldn’t be deleted', error);
      follow.current = undefined;
      setFailed(ERRORS.stepUndeleted);
      return;
    }
    setFailed(undefined);
    // Gone already, as from another tab: the page reads it gone, with nothing to give back.
    if (taken === undefined) return;
    const back = taken;
    const undo = async () => {
      follow.current = { id: step.id, shows: (list) => has(list, step.id) };
      // A done one goes back under what's done, open so it's seen: done as the store had it, as a
      // step deleted in its moment is shown undone but kept ticked.
      if (back.item.doneAt !== undefined) setOpen(true);
      try {
        // False where the application is gone, as the page then reads, or has the step again.
        if (!(await changes.giveBack(back))) return false;
      } catch (error) {
        logger.error('Applications: a deleted next step couldn’t be put back', error);
        follow.current = undefined;
        showToast({ text: withCode(ERRORS.stepUnreturned), undo, back: 'It’s back.' });
      }
    };
    showToast({ text: 'Next step deleted.', undo, back: 'It’s back.' });
  };

  // One edit is open at a time: in its step's place, or last in what's left where its step is
  // gone, as in another tab, so it has no row to show in.
  const edited = editing === undefined ? undefined : steps.find((each) => each.id === editing.id);
  const edit = editing !== undefined && (
    <StepEdit
      key={editing.id}
      id={editing.id}
      draft={editing}
      onChange={(next) => {
        setEditing({ id: editing.id, ...next });
      }}
      onSave={() => {
        save(edited, editing);
      }}
      onCancel={() => {
        close(editing.id);
      }}
    />
  );
  const lost = editing !== undefined && edited === undefined;
  // While a step is edited, the add row waits where it is, faded and out of reach (inert, so it's
  // neither pressed, typed in, tabbed to nor read out), keeping what's written in it: two step
  // boxes, two dates, Save and Add at once read as one form twice. Taking the row away would move
  // everything under it, a done step's edit too.
  const paused = editing !== undefined;

  const row = (step: Step, from: readonly Step[]) =>
    editing?.id === step.id ? (
      edit
    ) : (
      <StepRow
        key={step.id}
        step={step}
        now={now}
        dayId={`${panel}-${step.id}`}
        held={held.get(step.id)?.ticked === true}
        onTick={(on, at) => {
          tick(step, on, at, from);
        }}
        onEdit={() => {
          // One ticked a moment ago is done: its edit opens among what's done, shown.
          if (held.get(step.id)?.ticked === true) {
            release(step.id);
            setOpen(true);
          }
          setEditing({ id: step.id, words: step.words, due: step.due ?? '' });
        }}
        onDelete={() => void remove(step, from)}
      />
    );

  const idle = todo.length === 0 && !lost;
  return (
    <div ref={part} className={styles['steps']}>
      {quiet !== undefined && <GoneQuiet id={id} quiet={quiet} now={now} idle={idle} />}
      {idle ? (
        !coming &&
        quiet === undefined && (
          <p data-glide className={styles['none']}>
            Nothing next yet.
          </p>
        )
      ) : (
        <ul className={styles['stepList']}>
          {todo.map((step) => row(step, todo))}
          {lost && edit}
        </ul>
      )}
      {steps.length >= MOST_STEPS ? (
        <p data-glide className={styles['none']}>
          An application keeps up to 100 next steps.
        </p>
      ) : (
        <form
          data-glide
          className={styles['adding']}
          noValidate
          inert={paused}
          {...(paused && { 'data-paused': true })}
          onSubmit={(event) => {
            event.preventDefault();
            if (!paused) add();
          }}
        >
          <div className={styles['addingWords']} data-adding>
            <Field
              label="Add a next step"
              grows
              value={words}
              maxLength={WORDS_MOST}
              onChange={(next) => {
                setWords(next);
                setMissing(false);
              }}
              {...(missing && { error: STEP_MISSING })}
            />
            {/* Read out as it comes, as the focus can have been there already. */}
            {missing && <VisuallyHidden role="alert">{STEP_MISSING}</VisuallyHidden>}
          </div>
          <DateField
            label="Due (optional)"
            value={due}
            onChange={setDue}
            action={
              <Button variant="secondary" type="submit">
                Add
              </Button>
            }
          />
        </form>
      )}
      {failed !== undefined && <Failure error={failed} className={styles['problem']} {...shown} />}
      {done.length > 0 && (
        <div className={styles['done']} data-done data-glide>
          <Button
            variant="link"
            aria-expanded={open}
            {...(open && { 'aria-controls': panel })}
            onPress={() => {
              setOpen(!open);
            }}
          >
            {open ? 'Hide done steps' : `Show done steps (${String(done.length)})`}
          </Button>
          {open && (
            <ul id={panel} className={styles['stepList']}>
              {done.map((step) => row(step, done))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
