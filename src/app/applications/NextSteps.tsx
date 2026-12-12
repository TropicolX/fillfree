import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { MOST_STEPS, type Step } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { DateField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import type { ApplicationChanges } from './application-changes';
import { dueOf, listOf } from './next-steps';
import styles from './application.module.css';

/*
 * What's left to do on an application, on its page: each step a checkbox with its day under it,
 * what's left first; under them a row to add one, its day optional; and last, ticked ones under a
 * disclosure, closed as the page opens. Each change is kept as it's made, and one that can't be leaves the page
 * as it was and says so under the part, with its code. Focus follows a ticked step to where it
 * shows; where it no longer shows, it goes to the step that took its place, else the add row,
 * else what's done's toggle.
 */

/** The most a step's words hold, as the record keeps them. */
const WORDS_MOST = 500;

export function NextSteps({
  id,
  steps,
  changes,
  now,
}: {
  id: string;
  steps: readonly Step[];
  changes: Pick<ApplicationChanges, 'add' | 'replace'>;
  now: number;
}) {
  const shown = useContext(ShownAt);
  const { todo, done } = listOf(steps);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState('');
  const [due, setDue] = useState('');
  const part = useRef<HTMLDivElement>(null);
  const panel = useId();
  /** A step ticked or unticked, for focus to follow once the page shows it moved. */
  const follow = useRef<{ id: string; done: boolean; instead: string | undefined } | undefined>(
    undefined,
  );

  const boxOf = (step: string) =>
    part.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(step)}"] input`);
  const field = () => part.current?.querySelector<HTMLElement>('[data-adding] input');
  /** What's done's toggle, there once a step is ticked: where focus goes with no add row. */
  const doneToggle = () => part.current?.querySelector<HTMLElement>('[data-done] button');

  useLayoutEffect(() => {
    const want = follow.current;
    if (want === undefined) return;
    const moved = steps.find((step) => step.id === want.id);
    if (moved !== undefined && (moved.doneAt !== undefined) !== want.done) return;
    follow.current = undefined;
    (
      boxOf(want.id) ??
      (want.instead === undefined ? undefined : boxOf(want.instead)) ??
      field() ??
      doneToggle()
    )?.focus();
  });

  /**
   * Whether a change was kept, said under the part where it wasn't, and logged with why: what was
   * thrown, or that there's no application to keep it on.
   */
  const kept = async (
    saving: Promise<unknown>,
    log: (cause: unknown) => void,
  ): Promise<boolean> => {
    let result: unknown;
    try {
      result = await saving;
    } catch (error) {
      log(error);
      setFailed(true);
      return false;
    }
    const gone = result === false || result === undefined;
    if (gone) log(new Error('The application is gone from the tracker.'));
    setFailed(gone);
    return !gone;
  };

  const tick = (step: Step, on: boolean, at: number, from: readonly Step[]) => {
    const place = from.indexOf(step);
    follow.current = {
      id: step.id,
      done: on,
      instead: (from[place + 1] ?? from[place - 1])?.id,
    };
    const { doneAt: _doneAt, ...rest } = step;
    void kept(changes.replace(id, 'steps', on ? { ...rest, doneAt: at } : rest), (cause) => {
      if (on) logger.error('Applications: a next step couldn’t be ticked', cause);
      else logger.error('Applications: a next step couldn’t be unticked', cause);
    }).then((saved) => {
      if (!saved) follow.current = undefined;
    });
  };

  const add = () => {
    const written = words.trim();
    if (written === '') return;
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
    ).then((saved) => {
      if (saved) return;
      setWords((typed) => (typed === '' ? written : typed));
      setDue((typed) => (typed === '' ? day : typed));
    });
  };

  const row = (step: Step, from: readonly Step[]) => (
    <StepRow
      key={step.id}
      step={step}
      now={now}
      dayId={`${panel}-${step.id}`}
      onTick={(on, at) => {
        tick(step, on, at, from);
      }}
    />
  );

  return (
    <div ref={part} className={styles['steps']}>
      {todo.length === 0 ? (
        <p className={styles['none']}>Nothing next yet.</p>
      ) : (
        <ul className={styles['stepList']}>{todo.map((step) => row(step, todo))}</ul>
      )}
      {steps.length >= MOST_STEPS ? (
        <p className={styles['none']}>An application keeps up to 100 next steps.</p>
      ) : (
        <form
          className={styles['adding']}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div className={styles['addingWords']} data-adding>
            <Field
              label="Add a next step"
              value={words}
              maxLength={WORDS_MOST}
              onChange={setWords}
            />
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
      {failed && <Failure error={ERRORS.stepUnsaved} className={styles['problem']} {...shown} />}
      {done.length > 0 && (
        <div className={styles['done']} data-done>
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

/** A step: its box, labelled by its words, with its day right under them. */
function StepRow({
  step,
  now,
  dayId,
  onTick,
}: {
  step: Step;
  now: number;
  /** The day's id, as it describes the step. */
  dayId: string;
  /** Ticked or unticked, and when. */
  onTick: (on: boolean, at: number) => void;
}) {
  const day = dueOf(step, now);
  const ticked = step.doneAt !== undefined;
  return (
    <li data-step={step.id}>
      <Checkbox
        long
        isSelected={ticked}
        onChange={(on) => {
          onTick(on, Date.now());
        }}
        {...(day === undefined ? {} : { 'aria-describedby': dayId })}
      >
        <span className={styles['stepText']}>
          <span className={ticked ? styles['ticked'] : styles['stepWords']}>{step.words}</span>
          {day !== undefined && (
            // Said as what describes the step, not as its name.
            <span
              id={dayId}
              aria-hidden="true"
              className={day.overdue ? styles['overdue'] : styles['day']}
            >
              {day.words}
            </span>
          )}
        </span>
      </Checkbox>
    </li>
  );
}
