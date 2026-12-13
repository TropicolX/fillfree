import { useContext, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import type { Card } from './board';
import styles from './weekly-goal.module.css';
import { firstDayOf, GOAL, goalOf, goalShare, goalWords, sentInWeek } from './weekly-goal';

/*
 * The weekly goal at the head of "Your applications" (SPEC 4.11; DESIGN 7, "Next steps, reminders
 * and a weekly goal"): with none set, "Set a weekly goal"; set, the week's sent applications
 * against it, with a bar, and "Change". Either opens the form in the line's place.
 */

export interface GoalServices {
  /** The goal, or none. */
  read: () => Promise<number | null>;
  /** Keeps a goal, or none. */
  keep: (goal: number | null) => Promise<unknown>;
}

const GOAL_WRONG = `Enter a whole number from ${String(GOAL.least)} to ${String(GOAL.most)}.`;

export function WeeklyGoal({
  cards,
  now,
  read,
  keep,
}: GoalServices & {
  /** Every application as its card, for the ones sent this week. */
  cards: readonly Card[];
  now: number;
}) {
  const [goal, setGoal] = useState<number | null | 'unread'>();
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  // The line's button, "Set a weekly goal" or "Change", which focus goes back to as the form closes.
  const opener = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const [firstDay] = useState(() => firstDayOf());

  useEffect(() => {
    let live = true;
    read().then(
      (kept) => {
        if (live) setGoal(kept);
      },
      (error: unknown) => {
        // Without it, the board stands as it is: the goal is no more than a line at its head.
        logger.error('Applications: the weekly goal couldn’t be read', error);
        if (live) setGoal('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read]);

  useEffect(() => {
    if (editing || !refocus.current) return;
    refocus.current = false;
    opener.current?.focus();
  });

  if (goal === undefined || goal === 'unread') return null;

  const close = () => {
    setFailed(false);
    setEditing(false);
    refocus.current = true;
  };
  const save = (next: number | null) => {
    keep(next).then(
      () => {
        setGoal(next);
        close();
      },
      (error: unknown) => {
        logger.error('Applications: the weekly goal wasn’t kept', error);
        setFailed(true);
      },
    );
  };

  if (editing) {
    return (
      <GoalForm
        goal={goal}
        failed={failed}
        onSave={save}
        onRemove={() => {
          save(null);
        }}
        onCancel={close}
      />
    );
  }
  const open = () => {
    setEditing(true);
  };
  if (goal === null) {
    return (
      <div className={styles['goal']}>
        <Button variant="link" ref={opener} onPress={open}>
          Set a weekly goal
        </Button>
      </div>
    );
  }
  const sent = sentInWeek(cards, now, firstDay);
  return (
    <div className={styles['goal']}>
      <div className={styles['week']}>
        <p className={styles['line']}>
          {sent >= goal && (
            <span className={styles['tick']} aria-hidden="true">
              <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
                <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
          {goalWords(sent, goal)}
        </p>
        {/* The line says it in words; the bar only shows it. */}
        <div className={styles['bar']} aria-hidden="true">
          <div
            className={styles['fill']}
            style={{ inlineSize: `${String(goalShare(sent, goal) * 100)}%` }}
          />
        </div>
      </div>
      <Button variant="link" ref={opener} onPress={open}>
        Change
      </Button>
    </div>
  );
}

/**
 * The goal's form, in its line's place: its number, focused as it opens, with "Save goal",
 * "Remove goal" where there's one to remove, and "Cancel". Enter saves; Escape leaves it as it was.
 */
function GoalForm({
  goal,
  failed,
  onSave,
  onRemove,
  onCancel,
}: {
  goal: number | null;
  /** The last save failed. */
  failed: boolean;
  onSave: (goal: number) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const shown = useContext(ShownAt);
  const form = useRef<HTMLFormElement>(null);
  const [typed, setTyped] = useState(goal === null ? '' : String(goal));
  const [wrong, setWrong] = useState(false);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    form.current?.querySelector('input')?.focus();
  }, []);
  // Escape anywhere in it leaves it, from the field or a button alike.
  useEffect(() => {
    const element = form.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel.current();
    };
    element?.addEventListener('keydown', onKey);
    return () => {
      element?.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <form
      ref={form}
      className={styles['form']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const next = goalOf(typed);
        if (next === undefined) {
          setWrong(true);
          return;
        }
        onSave(next);
      }}
    >
      <div className={styles['number']}>
        <Field
          label="Applications a week"
          help="How many you’d like to send. You can change it any time."
          inputMode="numeric"
          value={typed}
          onChange={(value) => {
            setTyped(value);
            if (wrong && goalOf(value) !== undefined) setWrong(false);
          }}
          {...(wrong ? { error: GOAL_WRONG } : {})}
          action={
            <>
              <Button variant="secondary" type="submit">
                Save goal
              </Button>
              <span className={styles['links']}>
                {goal !== null && (
                  <Button variant="link" onPress={onRemove}>
                    Remove goal
                  </Button>
                )}
                <Button variant="link" onPress={onCancel}>
                  Cancel
                </Button>
              </span>
            </>
          }
        />
      </div>
      {failed && <Failure error={ERRORS.goalUnsaved} className={styles['problem']} {...shown} />}
    </form>
  );
}
