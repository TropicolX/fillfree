import { useRef, useState } from 'react';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import {
  LONGEST_NAME,
  MOST_SAVED,
  nameFor,
  type NotSaved,
  type SavedSearch,
} from '../../jobs/saved-searches';
import type { JobSearch } from '../../jobs/search';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import styles from './search.module.css';

interface SaveProps {
  search: JobSearch;
  /** The searches saved already, for their names and how many there are. */
  saved: readonly SavedSearch[];
  /** Keeps it under a name, and gives it as kept, or why it wasn't. */
  onSave: (name: string, search: JobSearch) => Promise<SavedSearch | NotSaved>;
  /** Once it's kept. */
  onSaved: (saved: SavedSearch) => void;
}

/** What's wrong with a name, said under it. */
const TAKEN = 'A saved search has that name already. Give this one another.';
const EMPTY = 'Give it a name.';

/**
 * "Save this search" (DESIGN 7, "The Jobs page's search"): a link in the count line, opening a
 * dialog with the search's name filled in from it and selected, so typing replaces it. Past the
 * most kept, the dialog says to remove one instead.
 */
export function SaveSearch(props: SaveProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="link"
        onPress={() => {
          setOpen(true);
        }}
      >
        Save this search
      </Button>
      <Dialog title="Save this search" isOpen={open} onOpenChange={setOpen}>
        <Save
          {...props}
          onClose={() => {
            setOpen(false);
          }}
        />
      </Dialog>
    </>
  );
}

function Save({ search, saved, onSave, onSaved, onClose }: SaveProps & { onClose: () => void }) {
  const [typed, setTyped] = useState(() => nameFor(search));
  // What's wrong with the name is said once "Save" turns it back, not while it's typed.
  const [wrong, setWrong] = useState<string>();
  const [full, setFull] = useState(saved.length >= MOST_SAVED);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const opening = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  const turnBack = (why: string) => {
    setWrong(why);
    form.current?.querySelector('input')?.focus();
  };
  const save = async () => {
    if (saving) return;
    const name = typed.trim();
    if (name === '') {
      turnBack(EMPTY);
      return;
    }
    if (saved.some((each) => each.name.toLowerCase() === name.toLowerCase())) {
      turnBack(TAKEN);
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      const kept = await onSave(name, search);
      setSaving(false);
      // Saved meanwhile from another tab: it says so here, as it would have on opening.
      if (kept === 'full') setFull(true);
      else if (kept === 'name-taken') turnBack(TAKEN);
      else if (kept === 'no-name') turnBack(EMPTY);
      // Nothing to keep: the search was cleared meanwhile.
      else if (kept === 'no-search') onClose();
      else {
        onClose();
        onSaved(kept);
      }
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  if (full) {
    return (
      <div className={styles['dialogForm']}>
        <p className={styles['dialogLine']}>
          {`${String(MOST_SAVED)} searches are saved, the most fillfree keeps. Remove one to save another.`}
        </p>
        <OverlayActions>
          <Button variant="secondary" onPress={onClose}>
            Close
          </Button>
        </OverlayActions>
      </div>
    );
  }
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
        value={typed}
        onChange={(name) => {
          setTyped(name);
          setWrong(undefined);
        }}
        maxLength={LONGEST_NAME}
        // The dialog opens for this one field, on their own press, with the name ready to replace.
        // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
        autoFocus
        onFocus={(event) => {
          if (!opening.current) return;
          opening.current = false;
          event.target.select();
        }}
        validationBehavior="aria"
        {...(wrong === undefined ? {} : { error: wrong })}
      />
      {failed && <Failure error={ERRORS.searchUnsaved} step="jobs" className={styles['problem']} />}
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
