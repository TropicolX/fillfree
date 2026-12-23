import { useEffect, useRef } from 'react';
import { OWN_WORDS_MOST } from '../../calendars/kept-interviews';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import styles from './application.module.css';

/** What's written in a step of their own's edit, before it's saved. */
export interface OwnDraft {
  id: string;
  words: string;
  /** Why it can't be saved as it is, under its words. */
  error?: string;
}

/**
 * A step of their own in "Get ready" being edited, in its row's place: its words, with "Save" and
 * "Cancel". Its words take focus as it opens; Enter saves, and Escape leaves it as it was.
 */
export function OwnStepEdit({
  draft,
  onChange,
  onSave,
  onCancel,
}: {
  draft: OwnDraft;
  onChange: (words: string) => void;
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
    <li data-step={draft.id} data-editing className={styles['editing']}>
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <Field
          label="Step"
          grows
          value={draft.words}
          maxLength={OWN_WORDS_MOST}
          {...(draft.error === undefined ? {} : { error: draft.error })}
          onChange={onChange}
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
