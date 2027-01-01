import { useContext, useRef, useState } from 'react';
import { Failure, ShownAt } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { STAGES, type ApplicationRecord, type Stage } from '../../tracker/record';
import type { AddedByHand, ByHand } from '../../tracker/records-repository';
import { Button } from '../../ui/components/Button';
import { DateField } from '../../ui/components/DateField';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { Select } from '../../ui/components/Select';
import {
  alreadyWords,
  asksDay,
  byHandOf,
  type Given,
  givenAt,
  LONGEST,
  problemsOf,
  type Problems,
  type Start,
} from './add-application';
import { STAGE_NAMES } from './board';
import { dayOf } from './next-steps';
import styles from './add-application.module.css';

/** Adding an application by hand, and taking it off again with "Undo". */
export interface Adding {
  /** Adds it, or gives back the one already kept for its job; rejects where it can't be kept. */
  add: (byHand: ByHand) => Promise<AddedByHand>;
  /** Takes it off the board; rejects where it can't. */
  undo: (id: string) => Promise<void>;
}

const STAGE_OPTIONS = STAGES.map((id) => ({ id, label: STAGE_NAMES[id] }));

/** The fields in the order they're checked, so focus goes to the first that's wrong. */
const FIELDS: readonly (keyof Problems)[] = ['title', 'link', 'day'];

/**
 * "Add an application" (SPEC 4.11; DESIGN 7, "Adding an application by hand"): its title, company,
 * link, stage and the day they applied, checked as "Add application" is pressed. A press on the
 * scrim leaves it open, as what's typed would go with it; Escape and "Cancel" close it. Opened from
 * something of theirs, as an interview, it starts with what that says (`start`).
 */
export function AddApplication({
  isOpen,
  ...rest
}: {
  isOpen: boolean;
  add: Adding['add'];
  /** What it starts with, where it's for something of theirs. */
  start?: Start | undefined;
  /** Told the record added, once it's kept. */
  onAdded: (record: ApplicationRecord) => void;
  onClose: () => void;
  now?: () => number;
}) {
  return (
    <Dialog
      title="Add an application"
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
  add,
  start,
  onAdded,
  onClose,
  now = Date.now,
}: {
  add: Adding['add'];
  start?: Start | undefined;
  onAdded: (record: ApplicationRecord) => void;
  onClose: () => void;
  now?: () => number;
}) {
  const [today] = useState(() => dayOf(now()));
  const [given, setGiven] = useState<Given>(() => givenAt(start, today));
  // What's wrong is said once "Add application" turns it back, not while it's typed.
  const [checked, setChecked] = useState(false);
  // The link of a job already kept, and where that one stands.
  const [already, setAlready] = useState<{ link: string; stage: Stage }>();
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const at = useContext(ShownAt);
  const dayOptional = start !== undefined;
  const problems = problemsOf(given, now(), { dayOptional });
  const linkProblem =
    problems.link ?? (already?.link === given.link ? alreadyWords(already.stage) : undefined);
  const shown = (problem: string | undefined) =>
    checked && problem !== undefined ? { error: problem } : {};
  const change = (part: Partial<Given>) => {
    setGiven((was) => ({ ...was, ...part }));
  };
  const focusOn = (field: keyof Problems) => {
    form.current?.querySelector<HTMLInputElement>(`[data-field="${field}"] input`)?.focus();
  };
  const submit = async () => {
    if (adding) return;
    setChecked(true);
    const wrong = FIELDS.find((field) => problems[field] !== undefined);
    if (wrong !== undefined) {
      focusOn(wrong);
      return;
    }
    setAdding(true);
    setFailed(false);
    try {
      const result = await add(byHandOf(given, now()));
      if ('already' in result) {
        setAlready({ link: given.link, stage: result.already.stage });
        setAdding(false);
        focusOn('link');
        return;
      }
      onAdded(result.added);
    } catch (error) {
      logger.error('Applications: an application added by hand wasn’t kept', error);
      setFailed(true);
      setAdding(false);
    }
  };
  return (
    <form
      ref={form}
      className={styles['form']}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {start !== undefined && <p className={styles['lead']}>{start.lead}</p>}
      <div data-field="title">
        <Field
          label="Job title"
          value={given.title}
          onChange={(title) => {
            change({ title });
          }}
          maxLength={LONGEST.title}
          // The dialog opens on their own press, and the title is the one thing it needs.
          // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened
          autoFocus
          validationBehavior="aria"
          {...shown(problems.title)}
        />
      </div>
      <Field
        label="Company (optional)"
        value={given.company}
        onChange={(company) => {
          change({ company });
        }}
        maxLength={LONGEST.company}
      />
      <div data-field="link">
        <Field
          label="Link to the posting (optional)"
          help="Where the job is, if it’s online."
          type="url"
          value={given.link}
          onChange={(link) => {
            change({ link });
          }}
          maxLength={LONGEST.link}
          validationBehavior="aria"
          {...shown(linkProblem)}
        />
      </div>
      <Select
        label="Stage"
        options={STAGE_OPTIONS}
        value={given.stage}
        onChange={(selected) => {
          const stage = STAGES.find((each) => each === selected);
          if (stage !== undefined) change({ stage });
        }}
      />
      {asksDay(given.stage) && (
        <div data-field="day">
          <DateField
            label={dayOptional ? 'Applied on (optional)' : 'Applied on'}
            value={given.day}
            onChange={(day) => {
              change({ day });
            }}
            max={today}
            {...shown(problems.day)}
          />
        </div>
      )}
      {failed && <Failure error={ERRORS.addUnkept} className={styles['problem']} {...at} />}
      <OverlayActions>
        <Button type="submit" variant="primary" isPending={adding} working="Adding">
          Add application
        </Button>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </form>
  );
}
