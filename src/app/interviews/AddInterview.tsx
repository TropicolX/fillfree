import { useContext, useRef, useState } from 'react';
import type { GivenInterview } from '../../calendars/interviews-by-hand';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import type { ApplicationRecord } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import { DateField, TimeField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { Select } from '../../ui/components/Select';
import { LONGEST } from '../applications/add-application';
import type { Adding } from '../applications/AddApplication';
import form from '../applications/add-application.module.css';
import { applicationWords } from '../applications/due-steps';
import {
  applicationOf,
  BLANK,
  daysFor,
  ELSEWHERE,
  type Given,
  interviewOf,
  LENGTHS,
  lengthWords,
  LONGEST_PLACE,
  type Problems,
  problemsOf,
} from './add-interview';
import type { Named } from './interviews-read';
import styles from './interviews.module.css';

/** Adding an interview by hand, and taking it off again with "Undo". */
export interface AddingInterview {
  /** Keeps it: its id. Rejects where it can't be kept. */
  add: (interview: GivenInterview) => Promise<string>;
  /** Takes it off; rejects where it can't. */
  delete: (uid: string) => Promise<unknown>;
}

/** What was added: the interview, and its application where that came with it. */
export interface AddedInterview {
  uid: string;
  application?: ApplicationRecord;
}

const LENGTH_OPTIONS = LENGTHS.map((minutes) => ({
  id: String(minutes),
  label: lengthWords(minutes),
}));

/** The fields in the order they're checked, so focus goes to the first that's wrong. */
const FIELDS: readonly (keyof Problems)[] = ['application', 'title', 'day', 'time'];

interface AddInterviewProps {
  /** The applications it can be for, in the order they're offered. */
  applications: readonly Named[];
  add: AddingInterview['add'];
  /** Adds the application too, for a job that's not on the board, and takes it off again. */
  adding: Adding;
  /** Told what was added, once it's kept. */
  onAdded: (added: AddedInterview) => void;
  onClose: () => void;
  now?: () => number;
}

/**
 * "Add an interview" (DESIGN 7, "What's next leads: Interviews and an application"): for one that's
 * in no calendar fillfree reads. Checked as "Add interview" is pressed; a press on the scrim leaves
 * it open, as "Add an application" stays.
 */
export function AddInterview({ isOpen, ...rest }: AddInterviewProps & { isOpen: boolean }) {
  return (
    <Dialog
      title="Add an interview"
      isOpen={isOpen}
      dismissable={false}
      onOpenChange={(open) => {
        if (!open) rest.onClose();
      }}
    >
      <Add {...rest} />
    </Dialog>
  );
}

function Add({
  applications,
  add,
  adding: { add: addApplication, undo: undoApplication },
  onAdded,
  onClose,
  now = Date.now,
}: AddInterviewProps) {
  // With nothing on the board there's nothing to choose: the job is asked straight away.
  const [asks] = useState(applications.length > 0);
  const [given, setGiven] = useState<Given>({ ...BLANK, application: asks ? '' : ELSEWHERE });
  // What's wrong is said once "Add interview" turns it back, not while it's filled.
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const shape = useRef<HTMLFormElement>(null);
  const at = useContext(ShownAt);
  const { first, last } = daysFor(now());
  const problems = problemsOf(given, now());
  const shown = (field: keyof Problems) => {
    const problem = problems[field];
    return checked && problem !== undefined ? { error: problem } : {};
  };
  const change = (part: Partial<Given>) => {
    setGiven((was) => ({ ...was, ...part }));
  };

  // The application added for an interview that couldn't be kept, until it's taken off again.
  const left = useRef<string>(undefined);
  const takeOff = async () => {
    // One they've chosen since is theirs to keep.
    if (left.current !== undefined && left.current !== given.application)
      await undoApplication(left.current);
    left.current = undefined;
  };
  /** Adds it to the application chosen, or to one added for it, which goes again if it can't be. */
  const keep = async (): Promise<AddedInterview> => {
    // One still there from the last try would be on the board twice.
    await takeOff();
    if (given.application !== ELSEWHERE)
      return { uid: await add(interviewOf(given, given.application)) };
    const result = await addApplication(applicationOf(given));
    // One on the board already isn't "Undo"'s to take off.
    if ('already' in result) return { uid: await add(interviewOf(given, result.already.id)) };
    const application = result.added;
    try {
      return { uid: await add(interviewOf(given, application.id)), application };
    } catch (error) {
      left.current = application.id;
      await takeOff().catch((stays: unknown) => {
        logger.error('Interviews: an application added for one that wasn’t kept stays', stays);
      });
      throw error;
    }
  };
  const submit = async () => {
    setChecked(true);
    const wrong = FIELDS.find((field) => problems[field] !== undefined);
    if (wrong !== undefined) {
      shape.current
        ?.querySelector<HTMLElement>(`[data-field="${wrong}"] :is(input, button)`)
        ?.focus();
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      onAdded(await keep());
    } catch (error) {
      logger.error('Interviews: an interview added by hand wasn’t kept', error);
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <form
      ref={shape}
      className={form['form']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {asks && (
        <div data-field="application">
          <Select
            label="Which application?"
            options={[
              ...applications.map((each) => ({ id: each.id, label: applicationWords(each) })),
              { id: ELSEWHERE, label: 'A job that’s not on your board' },
            ]}
            value={given.application === '' ? null : given.application}
            onChange={(id) => {
              change({ application: String(id) });
            }}
            // The dialog opens on their own press, and which it's for is the first thing it needs.
            // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
            autoFocus
            {...shown('application')}
          />
        </div>
      )}
      {given.application === ELSEWHERE && (
        <>
          <div data-field="title">
            <Field
              label="Job title"
              value={given.title}
              onChange={(title) => {
                change({ title });
              }}
              maxLength={LONGEST.title}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
              autoFocus={!asks}
              validationBehavior="aria"
              {...shown('title')}
            />
          </div>
          <Field
            label="Company (optional)"
            help="This job goes on your board too, at Interviewing."
            value={given.company}
            onChange={(company) => {
              change({ company });
            }}
            maxLength={LONGEST.company}
          />
        </>
      )}
      <div className={styles['when']}>
        <div data-field="day">
          <DateField
            label="Day"
            value={given.day}
            onChange={(day) => {
              change({ day });
            }}
            min={first}
            max={last}
            fills
            {...shown('day')}
          />
        </div>
        <div data-field="time">
          <TimeField
            label="Time"
            value={given.time}
            onChange={(time) => {
              change({ time });
            }}
            fills
            {...shown('time')}
          />
        </div>
      </div>
      <Select
        label="How long"
        options={LENGTH_OPTIONS}
        value={String(given.minutes)}
        onChange={(minutes) => {
          change({ minutes: Number(minutes) });
        }}
      />
      <Field
        label="Where (optional)"
        help="An address, or the link to its call."
        value={given.place}
        onChange={(place) => {
          change({ place });
        }}
        maxLength={LONGEST_PLACE}
      />
      {failed && <Failure error={ERRORS.interviewUnadded} className={form['problem']} {...at} />}
      <OverlayActions>
        <Button type="submit" variant="primary" isDisabled={busy}>
          Add interview
        </Button>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </form>
  );
}
