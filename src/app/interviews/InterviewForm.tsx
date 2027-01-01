import { type ReactNode, useContext, useRef, useState } from 'react';
import type { ErrorEntry } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { DateField, TimeField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { Select } from '../../ui/components/Select';
import { LONGEST } from '../applications/add-application';
import form from '../applications/add-application.module.css';
import { applicationWords } from '../applications/due-steps';
import {
  daysFor,
  ELSEWHERE,
  type Given,
  lengthsWith,
  lengthWords,
  LONGEST_PLACE,
  type Problems,
  problemsOf,
} from './add-interview';
import type { Named } from './interviews-read';
import styles from './interviews.module.css';

/*
 * What "Add an interview" and "Edit the interview" ask (DESIGN 7, "What's next leads: Interviews
 * and an application"): which application it's for, when it is, how long and where. Checked as it's
 * sent; a press on the scrim leaves the dialog open, as "Add an application" stays.
 */

/** The fields in the order they're checked, so focus goes to the first that's wrong. */
const FIELDS: readonly (keyof Problems)[] = ['application', 'title', 'day', 'time'];

/** The dialog the form's in, open or closed. */
export function InterviewDialog({
  title,
  isOpen,
  onClose,
  children,
}: {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      title={title}
      isOpen={isOpen}
      dismissable={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {children}
    </Dialog>
  );
}

export function InterviewForm({
  start,
  applications,
  elsewhere = false,
  submit: words,
  working,
  save,
  error,
  onClose,
  now = Date.now,
}: {
  /** What the fields start with; the day it's on can stay, however long ago. */
  start: Given;
  /** The applications it can be for, in the order they're offered. */
  applications: readonly Named[];
  /** Whether it can be for a job that's not on the board, whose title and company are asked. */
  elsewhere?: boolean;
  /** The words of the button that sends it. */
  submit: string;
  /** What it says while it's kept. */
  working: string;
  /** Keeps what was given, with nothing wrong with it; rejects where it can't be kept. */
  save: (given: Given) => Promise<void>;
  /** Said where it can't be kept, what was given staying. */
  error: ErrorEntry;
  onClose: () => void;
  now?: (() => number) | undefined;
}) {
  // With nothing to choose between, which it's for isn't asked.
  const [asks] = useState(applications.length > (elsewhere ? 0 : 1));
  const [given, setGiven] = useState<Given>(start);
  // What's wrong is said once it's sent and turned back, not while it's filled.
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const shape = useRef<HTMLFormElement>(null);
  const at = useContext(ShownAt);
  const { first, last } = daysFor(now(), start.day);
  const problems = problemsOf(given, now(), start.day);
  const shown = (field: keyof Problems) => {
    const problem = problems[field];
    return checked && problem !== undefined ? { error: problem } : {};
  };
  const change = (part: Partial<Given>) => {
    setGiven((was) => ({ ...was, ...part }));
  };
  const submit = async () => {
    if (busy) return;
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
      await save(given);
    } catch (cause) {
      logger.error('Interviews: an interview given by hand wasn’t kept', cause);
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
              ...(elsewhere ? [{ id: ELSEWHERE, label: 'A job that’s not on your board' }] : []),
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
            // Where which it's for isn't asked, when it is comes first.
            focusOnShow={!asks && given.application !== ELSEWHERE}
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
        options={lengthsWith(start.minutes).map((minutes) => ({
          id: String(minutes),
          label: lengthWords(minutes),
        }))}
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
      {failed && <Failure error={error} className={form['problem']} {...at} />}
      <OverlayActions>
        <Button type="submit" variant="primary" isPending={busy} working={working}>
          {words}
        </Button>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </form>
  );
}
