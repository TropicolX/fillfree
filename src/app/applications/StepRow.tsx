import { useEffect, useRef } from 'react';
import type { Step } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { DateField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { EditMenu } from './EditMenu';
import { LEAVING } from './held';
import { dueOf, WORDS_MOST } from './next-steps';
import { StepDay } from './StepDay';
import styles from './application.module.css';

/** What's written in a step's edit, before it's saved. */
export interface StepDraft {
  words: string;
  /** `YYYY-MM-DD`, or empty for none. */
  due: string;
  /** Why it can't be saved as it is, under its words. */
  error?: string;
}

/** A step: its box, labelled by its words with its day right under them, and its menu. */
export function StepRow({
  step,
  now,
  dayId,
  held = false,
  onTick,
  onEdit,
  onDelete,
}: {
  step: Step;
  now: number;
  /** Ticked a moment ago, and still where it was: shown ticked. */
  held?: boolean;
  /** The day's id, as it describes the step. */
  dayId: string;
  /** Ticked or unticked, and when. */
  onTick: (on: boolean, at: number) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const day = dueOf(step, now);
  const ticked = held || step.doneAt !== undefined;
  return (
    <li
      data-step={step.id}
      data-glide={step.id}
      className={`${styles['step'] ?? ''} ${held ? (styles['leaving'] ?? '') : ''}`}
      {...(held ? { style: LEAVING } : {})}
    >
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
            <StepDay id={dayId} day={day} hidden />
          )}
        </span>
      </Checkbox>
      <EditMenu named={step.words} onEdit={onEdit} onDelete={onDelete} />
    </li>
  );
}

/**
 * A step being edited, in its row's place: the add row's fields, filled in, with "Save" and
 * "Cancel". Its words take focus as it opens; Enter saves, and Escape leaves it as it was.
 */
export function StepEdit({
  id,
  draft,
  onChange,
  onSave,
  onCancel,
}: {
  id: string;
  draft: StepDraft;
  onChange: (draft: StepDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    form.current?.querySelector('textarea')?.focus();
  }, []);
  // Escape anywhere in it leaves it, from either field or a button alike.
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
    <li data-step={id} data-editing data-glide={id} className={styles['editing']}>
      <form
        ref={form}
        className={styles['adding']}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <div className={styles['addingWords']}>
          <Field
            label="Next step"
            grows
            value={draft.words}
            maxLength={WORDS_MOST}
            {...(draft.error === undefined ? {} : { error: draft.error })}
            onChange={(words) => {
              onChange({ words, due: draft.due });
            }}
          />
        </div>
        <DateField
          label="Due (optional)"
          value={draft.due}
          onChange={(due) => {
            onChange({ ...draft, due });
          }}
          action={
            <>
              <Button variant="secondary" type="submit">
                Save
              </Button>
              <Button variant="link" onPress={onCancel}>
                Cancel
              </Button>
            </>
          }
        />
      </form>
    </li>
  );
}
