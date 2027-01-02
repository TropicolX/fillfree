import type { Topic } from '../../engine/classify';
import type { Step } from '../../engine/plan';
import type { Assessment } from '../../questions/assessment';
import { nameOf } from './assessment-words';
import { stepsLeft, triesList } from '../../engine/run';
import { ERRORS } from '../../errors/errors';

/*
 * What fillfree's panel says about a run, beside the practice form in onboarding and beside an
 * employer's form alike, so the real thing reads as the practice did.
 */

/** How many jobs and schools a run adds, or has added. */
export interface Adding {
  jobs: number;
  schools: number;
}

/** Where a run is. */
export type RunState =
  /** Nothing to fill a form with: no resume read and no answer saved. */
  | { state: 'empty' }
  /** Their profile couldn't be read, so what it could fill isn't known. */
  | { state: 'unread' }
  /** A profile, but nothing in it or in the saved answers that this form asks for. */
  | { state: 'nothing'; yours: number }
  /**
   * With `adding`, the jobs and schools a run adds to the form with its own "Add"; with `from`, the
   * name of the profile it fills from, said where the person keeps more than one; with `still`, how
   * many fields hold what fillfree put in before: an agent's run that left some for a fill, or an
   * undo that couldn't empty them.
   */
  | {
      state: 'ready';
      fillable: number;
      total: number;
      adding?: Adding;
      from?: string;
      still?: number;
    }
  /** With `at`, the field it's on, counted from one, of how many: where that's told as it goes. */
  | { state: 'filling'; at?: number; total?: number }
  /**
   * An undo is emptying what fillfree filled, the last first: `out`, the fields emptied so far, by
   * their IDs, and what the one in hand asks.
   */
  | { state: 'undoing'; out: readonly string[]; topic?: Topic }
  /** The person stopped it, with fields still to fill. */
  | { state: 'stopped'; filled: number; total: number; added?: Adding }
  /**
   * With `added`, the jobs and schools it put in whole, on a form that takes them one at a time:
   * no fields of the form once they're in, so counted apart.
   */
  | { state: 'filled'; filled: number; total: number; yours: number; added?: Adding };

const fields = (count: number) => (count === 1 ? 'field' : 'fields');

/** How many, in words: "a job", "2 jobs". */
const counted = (count: number, one: string) =>
  count === 1 ? `a ${one}` : `${String(count)} ${one}s`;

/** The jobs and schools a run adds, in words: "2 jobs and a school". */
const addingWords = ({ jobs, schools }: Adding) =>
  [jobs > 0 ? counted(jobs, 'job') : '', schools > 0 ? counted(schools, 'school') : '']
    .filter(Boolean)
    .join(' and ');

/** What fillfree filled before and is still in, after the ready line: " 7 are filled already." */
const stillWords = (still = 0) =>
  still === 0 ? '' : ` ${String(still)} ${still === 1 ? 'is' : 'are'} filled already.`;

/** The run's state in a sentence, as screen readers hear it when it changes. */
export function statusOf(run: RunState): string {
  switch (run.state) {
    case 'empty':
      return 'Nothing to fill this with yet.';
    case 'unread':
      return ERRORS.profileUnread.words;
    case 'nothing':
      return run.yours === 0
        ? 'Nothing left to fill here.'
        : `Nothing here fillfree can fill. ${String(run.yours)} left for you.`;
    case 'ready': {
      const adding = run.adding === undefined ? '' : addingWords(run.adding);
      const from = run.from === undefined ? '' : ` from ${run.from}`;
      const still = stillWords(run.still);
      if (adding !== '' && run.fillable === 0) return `Ready to add ${adding}${from}.${still}`;
      const filling = `Ready to fill ${String(run.fillable)} of ${String(run.total)} ${fields(run.total)}${from}`;
      return adding === '' ? `${filling}.${still}` : `${filling}, and add ${adding}.${still}`;
    }
    case 'filling':
      return 'Filling the form.';
    case 'undoing':
      return 'Emptying what fillfree filled.';
    case 'stopped': {
      const { filled, total, added } = run;
      const adding = added === undefined ? '' : addingWords(added);
      const areIn = `${String(filled)} of ${String(total)} ${filled === 1 ? 'is' : 'are'} in`;
      return adding === '' ? `Stopped. ${areIn}.` : `Stopped. ${areIn}, and ${adding}.`;
    }
    case 'filled': {
      const finish = finishOf(run);
      return finish === undefined
        ? `${filledWords(run)} ${String(run.yours)} left for you.`
        : `${finish.done} ${finish.next}`;
    }
  }
}

/** How far a fill is, beside its "Stop": "Filling 4 of 10". */
export const fillingWords = ({ at, total }: { at: number; total: number }): string =>
  `Filling ${String(at)} of ${String(total)}`;

/**
 * The count a ready line puts on the highlighter: what one press fills ("5 of 7"), the line's one
 * number. Nothing on any other line: a stop isn't a number to look at, and a finish has its stamp.
 */
export const markedOf = (run: RunState): string | undefined =>
  run.state === 'ready' && run.fillable > 0
    ? `${String(run.fillable)} of ${String(run.total)}`
    : undefined;

/**
 * A finish, said as what was done, then what's the person's now (DESIGN 7, "The finish"): the
 * status line, with the stamp beside it.
 */
export interface Finish {
  done: string;
  next: string;
  /**
   * The same as the brand's display line says it, lowercase, its last word on the highlighter
   * (DESIGN 7, "The finish", its card): "all 7 filled.", "ready to submit.".
   */
  shown: { words: string; marked: string };
}

/**
 * What a run filled, in a sentence: "Filled all 7 fields.", "Filled 6 of 7 fields, and added 2
 * jobs and a school."
 */
const filledWords = ({
  filled,
  total,
  added,
}: {
  filled: number;
  total: number;
  added?: Adding;
}): string => {
  const adding = added === undefined ? '' : addingWords(added);
  if (adding !== '' && filled === 0) return `Added ${adding}.`;
  const count =
    filled === total
      ? `Filled all ${String(total)} ${fields(total)}`
      : `Filled ${String(filled)} of ${String(total)} ${fields(total)}`;
  return adding === '' ? `${count}.` : `${count}, and added ${adding}.`;
};

/** A run's finish: it has filled what it could, and left nothing on the panel for the person. */
export function finishOf(run: RunState): Finish | undefined {
  if (run.state !== 'filled' || run.yours !== 0) return undefined;
  const { filled, total, added } = run;
  const done = { done: filledWords(run), next: 'Check it before you go on.' };
  if (added !== undefined && filled === 0) {
    return { ...done, shown: { words: `${addingWords(added)} `, marked: 'added.' } };
  }
  return {
    ...done,
    shown: {
      words: filled === total ? `all ${String(total)} ` : `${String(filled)} of ${String(total)} `,
      marked: 'filled.',
    },
  };
}

/**
 * What an undo did, once it's over: how many fields it emptied, the jobs and schools it took out
 * (`tookOut`), and what it left alone.
 */
export function emptiedWords(emptied: number, stillIn: number, tookOut?: Adding): string {
  const count = emptied === 0 ? '' : `Emptied ${String(emptied)} ${fields(emptied)}`;
  const out = tookOut === undefined ? '' : addingWords(tookOut);
  const did =
    out === '' ? count : count === '' ? `Took out ${out}` : `${count}, and took out ${out}`;
  // What it couldn't empty is said on a card of its own, under this.
  if (stillIn > 0) return did === '' ? '' : `${did}.`;
  const said = did === '' ? 'Nothing here was still as fillfree left it' : did;
  return `${said}. What you changed or answered yourself is as it was.`;
}

/** What a field asks, as the panel names it: its own words, its group's, or that it has none. */
export const askedBy = ({ label, group }: Step['field']): string =>
  label || group || 'A field with no label';

/** The most of a question a line of the panel quotes. */
const MOST_QUOTED = 60;

/** A question as a line of the panel quotes it: whole, or cut at a word's end with "…". */
export function quoted(asked: string): string {
  const words = asked.replace(/\s+/g, ' ').trim();
  if (words.length <= MOST_QUOTED) return words;
  const cut = words.slice(0, MOST_QUOTED);
  const end = cut.lastIndexOf(' ');
  return `${cut.slice(0, end > MOST_QUOTED / 2 ? end : MOST_QUOTED).replace(/[\s,;:.]+$/, '')}…`;
}

/** A field still to do once fillfree has done what it can: its question, and why it's the person's. */
export interface Left {
  /** The field's ID on the page, as the reader gave it. */
  id: string;
  label: string;
  why: string;
  /** Where it's left because the page didn't take what a run put in: that error's code. */
  code?: string;
}

/** What an assessment is, as the line under it says: "A timed test." (SPEC 2.4). */
const whatItIs = (assessment: Assessment) => {
  const name = nameOf(assessment);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}.`;
};

/** Why an assessment is theirs: fillfree doesn't do them (SPEC 2.4). */
const NEVER_DONE = 'fillfree never does these for you.';

/** Why a field that takes only some answers is theirs: theirs isn't one. */
const NO_FIT = 'What your profile has doesn’t fit this field.';

/** Why a step is left for the person, as a short sentence under its question. */
export function whyLeft(step: Step): string {
  switch (step.by) {
    case 'person':
      if (step.why === 'assessment') return `${whatItIs(step.assessment)} ${NEVER_DONE}`;
      // A salary asked as one number, or in bands: which of their range to give.
      if (step.saved !== undefined) return `You saved ${step.saved}. This one’s yours to choose.`;
      if (step.why === 'never-guessed') return 'fillfree never guesses this.';
      // Where they heard of the job: theirs where fillfree didn't find it.
      if (step.topic === 'how-heard') {
        return step.why === 'missing'
          ? 'Yours to answer.'
          : 'No option says where fillfree found it.';
      }
      // Years with a skill: theirs where the resume can't date it, or says fewer than asked.
      if (step.topic === 'years') {
        return step.why === 'missing' ? 'Your profile doesn’t say how long.' : 'Yours to answer.';
      }
      if (step.why === 'missing') return 'Not in your profile.';
      return step.why === 'no-code' ? 'This field takes a number with its country code.' : NO_FIT;
    case 'upload':
      return 'A file to attach.';
    case 'model':
      return 'Yours to answer.';
    // Planned for code and still there after a run: the page didn't take it, or a list didn't
    // have it.
    case 'code':
      return triesList(step) ? NO_FIT : ERRORS.fillRefused.words;
    case 'nobody':
      return '';
  }
}

/**
 * What's left for the person on a form as it stands, in the form's order, each named by what it
 * asks: on LinkedIn, where nothing is drawn on the page, this list is how they're pointed out
 * (SPEC 2.6). A field with no words of its own is named by its group's, or as one with no label.
 */
export const leftFor = (steps: readonly Step[]): Left[] =>
  stepsLeft(steps).map((step) => ({
    id: step.field.id,
    label: askedBy(step.field),
    why: whyLeft(step),
    ...(step.by === 'code' && !triesList(step) ? { code: ERRORS.fillRefused.code } : {}),
  }));
