import { useId, useRef, useState } from 'react';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { Button } from '../../ui/components/Button';
import { Radio, RadioGroup } from '../../ui/components/Choice';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import type { NextRole } from './changes';
import { NAME_LONGEST, nameProblem } from './profile-name';
import styles from './profiles-page.module.css';

/** What a new profile starts from: a copy of the one shown, another resume, or nothing. */
export type Start = 'copy' | 'resume' | 'nothing';

const START: readonly Start[] = ['copy', 'resume', 'nothing'];

/** What "New profile" makes: its name, what it starts from, and what it wants next. */
export interface Making {
  name: string;
  start: Start;
  /** What it wants next, the same as the one shown or new; nothing to have a form ask it. */
  nextRole: NextRole | undefined;
}

interface NewProfileProps {
  /** The name of the profile shown, which a copy is of. */
  shown: string;
  /** Every profile's name, as a new one with one of those couldn't be told apart from it. */
  names: readonly string[];
  /** What they want next under the one shown, offered to this one too; nothing where unsaid. */
  lookingFor: NextRole | undefined;
  /** Makes it; rejects where it can't be made. */
  onMake: (making: Making) => Promise<void>;
  onClose: () => void;
}

/**
 * "New profile" (DESIGN.md section 7, "More than one profile"): a name, what it starts from, and,
 * where they've said what they're looking for under the one shown, whether that holds for this one
 * too. One that can't be made leaves it open with what they gave it, and says so above its buttons.
 */
export function NewProfile({ isOpen, ...rest }: NewProfileProps & { isOpen: boolean }) {
  return (
    <Dialog
      title="New profile"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) rest.onClose();
      }}
    >
      <Make {...rest} />
    </Dialog>
  );
}

function Make({ shown, names, lookingFor, onMake, onClose }: NewProfileProps) {
  const [name, setName] = useState('');
  const [start, setStart] = useState<Start>('copy');
  const [same, setSame] = useState(true);
  const [words, setWords] = useState('');
  // What's wrong with the name is said once "Make profile" turns it back, not while it's typed.
  const [checked, setChecked] = useState(false);
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const said = useId();
  const wanted = name.trim();
  const wrong = nameProblem(wanted, names);
  const written = words.trim();
  const nextRole = (): NextRole | undefined => {
    if (lookingFor === undefined) return undefined;
    if (same) return lookingFor;
    return written === '' ? undefined : { words: written, taps: [], source: 'typed' };
  };
  const make = async () => {
    if (making) return;
    if (wrong !== undefined) {
      setChecked(true);
      // Back in the name, where what's wrong is said.
      form.current?.querySelector('input')?.focus();
      return;
    }
    setMaking(true);
    setFailed(false);
    try {
      await onMake({ name: wanted, start, nextRole: nextRole() });
    } catch {
      setFailed(true);
      setMaking(false);
    }
  };
  return (
    <form
      ref={form}
      className={styles['dialogForm']}
      onSubmit={(event) => {
        event.preventDefault();
        void make();
      }}
    >
      <Field
        label="Name"
        help="What it’s for, such as “Design lead”. Only you see it."
        value={name}
        onChange={setName}
        maxLength={NAME_LONGEST}
        // The dialog opens on their own press, and the name is the one thing it can't do without.
        // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
        autoFocus
        validationBehavior="aria"
        {...(checked && wrong !== undefined ? { error: wrong } : {})}
      />
      <RadioGroup
        label="Start from"
        value={start}
        onChange={(value) => {
          setStart(START.find((each) => each === value) ?? 'copy');
        }}
      >
        <Radio value="copy">A copy of {shown}</Radio>
        <Radio value="resume" description="You add it next, and check what fillfree read.">
          Another resume
        </Radio>
        <Radio value="nothing">Nothing yet. I’ll add it here</Radio>
      </RadioGroup>
      {lookingFor !== undefined && (
        <RadioGroup
          label="What you’re looking for"
          aria-describedby={said}
          value={same ? 'same' : 'new'}
          onChange={(value) => {
            setSame(value === 'same');
          }}
        >
          <p id={said} className={styles['said']}>
            “{lookingFor.words}”
          </p>
          <Radio value="same">Use the same answer</Radio>
          <Radio value="new">Write a new one</Radio>
        </RadioGroup>
      )}
      {lookingFor !== undefined && !same && (
        <Field
          label="Your answer for this profile"
          help="Leave it empty and fillfree asks when a form does."
          multiline
          value={words}
          onChange={setWords}
        />
      )}
      {failed && (
        <Failure error={ERRORS.profileUnmade} step="profiles" className={styles['problem']} />
      )}
      <OverlayActions>
        <Button type="submit" variant="primary" isPending={making} working="Making it">
          Make profile
        </Button>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </form>
  );
}
