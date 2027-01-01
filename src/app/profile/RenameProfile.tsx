import { useRef, useState } from 'react';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { NAME_LONGEST, nameProblem } from './profile-name';
import styles from './profiles-page.module.css';

interface RenameProps {
  /** The profile's name now. */
  name: string;
  /** Every other profile's name, as a name like one of those can't tell them apart. */
  others: readonly string[];
  /** Keeps the new name; rejects where it can't. */
  onRename: (name: string) => Promise<void>;
  onClose: () => void;
}

/**
 * "Rename profile" (DESIGN.md section 7, "More than one profile"): its name filled in and selected,
 * so typing replaces it. A name kept closes it, and focus goes back to "Rename"; one that can't be
 * kept leaves it open with what they typed, and says so above its buttons.
 */
export function RenameProfile({ isOpen, ...rest }: RenameProps & { isOpen: boolean }) {
  return (
    <Dialog
      title="Rename profile"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) rest.onClose();
      }}
    >
      <Rename {...rest} />
    </Dialog>
  );
}

function Rename({ name, others, onRename, onClose }: RenameProps) {
  const [typed, setTyped] = useState(name);
  // What's wrong with the name is said once "Save" turns it back, not while it's typed.
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Selected as the dialog opens, so typing replaces it; a later click places the caret.
  const opening = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  const wanted = typed.trim();
  const wrong = nameProblem(wanted, others);
  const save = async () => {
    if (saving) return;
    if (wrong !== undefined) {
      setChecked(true);
      // Back in the field, where what's wrong is said.
      form.current?.querySelector('input')?.focus();
      return;
    }
    if (wanted === name) {
      onClose();
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      await onRename(wanted);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  return (
    <form
      ref={form}
      className={styles['dialogForm']}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field
        label="Name"
        help="What it’s for, such as “Design lead”. Only you see it."
        value={typed}
        onChange={setTyped}
        maxLength={NAME_LONGEST}
        // The dialog opens for this one field, on their own press, with the name ready to replace.
        // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
        autoFocus
        onFocus={(event) => {
          if (!opening.current) return;
          opening.current = false;
          event.target.select();
        }}
        validationBehavior="aria"
        {...(checked && wrong !== undefined ? { error: wrong } : {})}
      />
      {failed && (
        <Failure error={ERRORS.profileUnrenamed} step="profiles" className={styles['problem']} />
      )}
      <OverlayActions>
        <Button type="submit" variant="primary" isPending={saving} working="Saving">
          Save
        </Button>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </form>
  );
}
