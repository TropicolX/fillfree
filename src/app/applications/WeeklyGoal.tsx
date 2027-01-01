import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import styles from './weekly-goal.module.css';
import { GOAL, goalOf } from './weekly-goal';

/*
 * The weekly goal, in the Applications head (SPEC 4.11; DESIGN 7, "The Applications head"): read
 * as the page opens, then "Set a weekly goal" or "Change the goal" ending the week's line. Either
 * opens the goal's form in that line's place, and focus goes back to the link as it closes.
 */

export interface GoalServices {
  /** The goal, or none. */
  read: () => Promise<number | null>;
  /** Keeps a goal, or none. */
  keep: (goal: number | null) => Promise<unknown>;
}

const GOAL_WRONG = `Enter a whole number from ${String(GOAL.least)} to ${String(GOAL.most)}.`;

export interface HeadGoal {
  /**
   * The goal, none set, "unread" where it can't be read, or "off" where the page has no setting
   * for it; not yet known while it's read.
   */
  goal: number | null | 'unread' | 'off' | undefined;
  /** "Set a weekly goal" or "Change the goal", or that it can't be read. */
  link: ReactNode;
  /** The goal's form, while it's open, for the head to show in place of the week. */
  form: ReactNode;
}

/**
 * The weekly goal as it's read, for a head that counts the week (Applications, and Jobs, which
 * only reads it): with `set` to change it as it's kept.
 */
export function useKeptGoal(read: GoalServices['read'] | undefined) {
  const [goal, set] = useState<HeadGoal['goal']>(read === undefined ? 'off' : undefined);
  useEffect(() => {
    if (read === undefined) return;
    let live = true;
    read().then(
      (kept) => {
        if (live) set(kept);
      },
      (error: unknown) => {
        // Without it, the week is counted on its own: the goal is no more than a measure.
        logger.error('Applications: the weekly goal couldn’t be read', error);
        if (live) set('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [read]);
  return { goal, set };
}

export function useHeadGoal(services: GoalServices | undefined): HeadGoal {
  const read = services?.read;
  const keep = services?.keep;
  const { goal, set: setGoal } = useKeptGoal(read);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useContext(ShownAt);
  // The link, which focus goes back to as the form closes.
  const opener = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (editing || !refocus.current) return;
    refocus.current = false;
    opener.current?.focus();
  });

  if (goal === 'unread')
    return { goal, link: <Failure error={ERRORS.goalUnread} {...shown} />, form: undefined };
  if (goal === undefined || goal === 'off' || keep === undefined)
    return { goal, link: undefined, form: undefined };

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
  const link = (
    <Button
      variant="link"
      inLine
      ref={opener}
      onPress={() => {
        setEditing(true);
      }}
    >
      {goal === null ? 'Set a weekly goal' : 'Change the goal'}
    </Button>
  );
  const form = editing ? (
    <GoalForm
      goal={goal}
      failed={failed}
      onSave={save}
      onRemove={() => {
        save(null);
      }}
      onCancel={close}
    />
  ) : undefined;
  return { goal, link, form };
}

/**
 * The goal's form, in place of the head's week: its number, focused as it opens, with "Save goal",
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
