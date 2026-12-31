import type { AddButton } from '../page/fill/adds';
import type { EmptyResult } from '../page/fill/empty';
import type { FillResult } from '../page/fill/basics';
import type { PutAway } from '../page/fill/entries';
import type { EntryLine } from '../page/sites/entries';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { isNeverGuessed } from './classify';
import { entriesAdded, entriesOn, entriesToAdd, sectionKind } from './entries';
import { accepts, codeAlone, holdsValue, type Fit } from './fit';
import { addInTurn, inTheOpenOne, opensOne, type AddedEntry } from './in-turn';
import { plan, type Answers, type FileToAttach, type Step } from './plan';
import { listCouldTake } from './saved-fit';

/**
 * A form fillfree can read and fill a field at a time, wherever it is: an application page
 * behind fillfree's script, asked through messages. Each field is named by the ID a read gave it.
 */
export interface FormPage {
  read: () => Promise<readonly Field[]>;
  /**
   * Puts a fit into a field that holds nothing. With `over`, what an earlier fill said the field
   * held, it goes in over that too, where the field still holds exactly it: a changed answer.
   */
  fill: (id: string, fit: Fit, over?: string) => Promise<FillResult>;
  /**
   * The choices of a list that holds none until it's opened, read by opening it and shutting it
   * again. A page that can't do that leaves it out, and such a list stays the person's.
   */
  choices?: (id: string) => Promise<readonly FieldOption[]>;
  /**
   * A box ticked, or the named boxes of a group, at the person's own press on a card: no run
   * ticks one. Left out by a page that can't.
   */
  tick?: (id: string, boxes?: readonly FieldOption[]) => Promise<FillResult>;
  /**
   * What a box that lists what's typed into it offers for some words, read by typing them and
   * taking them out again, at the person's press. Left out by a page that can't.
   */
  lookUp?: (id: string, words: string) => Promise<readonly FieldOption[]>;
  /** A file put into a file input, as choosing it there does. Left out by a page that can't. */
  attach?: (id: string, file: FileToAttach) => Promise<FillResult>;
  /**
   * Takes out of a field what a fill put in, where it still holds exactly that (`was`), for an
   * undo. Left out by a page that can't.
   */
  empty?: (id: string, was: string) => Promise<EmptyResult>;
  /**
   * Brings a field into the middle of the window and flashes its ring, at the person's press of
   * "Show me": whether it's on the page to show. Left out by a page that can't.
   */
  show?: (id: string) => Promise<boolean>;
  /**
   * The form's own buttons that add a group of questions, each with what it adds ("Work
   * Experience"). Left out by a page that can't.
   */
  adds?: () => Promise<readonly AddButton[]>;
  /** Presses one of those buttons, in a run, and waits for its new questions. */
  add?: (id: string) => Promise<FillResult>;
  /**
   * Puts away the job or school a field is part of, on a form that takes them one at a time, with
   * the form's own button. Left out by a page that can't, where a run fills the one that's open
   * and leaves it so.
   */
  putAway?: (id: string) => Promise<PutAway>;
  /**
   * Takes out a job or a school a run put away, for an undo, where its section still shows exactly
   * this line. Left out by a page that can't.
   */
  takeOut?: (section: string, line: EntryLine) => Promise<EmptyResult>;
}

/** A step code fills, from the profile or a saved answer. */
export type CodeStep = Extract<Step, { by: 'code' }>;

const isCodeStep = (step: Step): step is CodeStep => step.by === 'code';

/**
 * Whether a step types what the profile has into a list that shows its choices only once it's
 * opened or searched. One of these still to do after a run was tried, and its list didn't have it.
 */
export const triesList = (
  step: Step,
): step is CodeStep & { fit: Extract<CodeStep['fit'], { kind: 'text' }> } =>
  isCodeStep(step) && step.field.kind === 'combobox' && step.fit.kind === 'text';

/** The steps of a plan that code fills (SPEC 2.3), in the form's order. */
export const codeSteps = (steps: readonly Step[]): CodeStep[] => steps.filter(isCodeStep);

/** A field code filled, as it's told: what it's about, and where its answer came from. */
export type CodeFill =
  | {
      topic: Step['topic'];
      /** "file" is one of the person's own files, attached. */
      from: CodeStep['from'] | 'file';
      /** The choice taken, in the list's words, where it doesn't have their school. */
      other?: string;
    }
  /**
   * A whole job or school, put into a form that takes them one at a time: which, and its parts to
   * look at, in the form's words. It's no field of the form now.
   */
  | {
      topic: 'work-history' | 'education-history';
      from: 'added';
      words: string;
      check: readonly string[];
    };

/** The choice taken for a school a list doesn't have ("Other"), where a fill took one. */
const otherIn = (step: CodeStep, { value, other }: { value: string; other?: true }) =>
  other === true || (step.fit.kind === 'option' && step.fit.other === true) ? { other: value } : {};

/** The steps still to do on a form: everyone's but those left as they are. */
export const stepsLeft = (steps: readonly Step[]): Step[] =>
  steps.filter((step) => step.by !== 'nobody');

/** A custom list with nothing chosen and no options on the page: they exist only once it's open. */
const isShutList = (field: Field) =>
  field.kind === 'combobox' && field.options.length === 0 && !field.locked && !holdsValue(field);

/**
 * Whether a run may open a step's list to see its choices: a shut list, for a never-guessed
 * question the person has a saved answer to that a choice could say (SPEC 2.4), or for how they
 * heard of a job fillfree found (4.14). With no options to read, the plan could fit neither to
 * anything and left it to them. Any other shut list is left shut: one the profile answers is
 * typed into, which narrows it, and the rest are the person's whatever they offer. Known from the
 * plan alone, so the panel can say before a run that there's one to offer.
 */
export const mayOpen = (step: Step, answers: Answers): boolean =>
  isShutList(step.field) &&
  step.by === 'person' &&
  ((step.why === 'never-guessed' &&
    step.isPast !== true &&
    isNeverGuessed(step.topic) &&
    listCouldTake(step.field, step.topic, answers.saved, answers.workIn, answers.jobIn)) ||
    (step.topic === 'how-heard' && answers.heard !== undefined));

/** The profile's jobs and schools a run adds to a form, by how it's planned (`entriesAdded`). */
export const willAdd = (
  steps: readonly Step[],
  answers: Answers,
  adds: readonly AddButton[],
): ReturnType<typeof entriesAdded> =>
  answers.profile === undefined
    ? { job: [], school: [] }
    : entriesAdded(
        steps.map(({ field }) => field),
        answers.profile,
        adds,
        stepsLeft(steps)
          .filter(({ by }) => by !== 'code')
          .map(({ field }) => field),
      );

/** The file of the person's a step's field asks for: the resume, or this job's cover letter. */
export const fileFor = (step: Step, answers: Answers): FileToAttach | undefined =>
  step.topic === 'resume'
    ? answers.resume
    : step.topic === 'cover-letter'
      ? answers.coverLetter?.file
      : undefined;

/**
 * Whether a run may attach a file to a step's field: the form asks for a resume or a cover letter
 * as a file, nothing is in its input, fillfree kept the person's, and the input takes such a
 * file. Known from the plan alone, like `mayOpen`.
 */
export const mayAttach = (step: Step, answers: Answers): boolean => {
  const file = fileFor(step, answers);
  return (
    step.by === 'upload' &&
    step.field.kind === 'file' &&
    !step.field.locked &&
    !holdsValue(step.field) &&
    file !== undefined &&
    accepts(step.field.limits.accept, file)
  );
};

/** A step planned again once its list's choices are known, where a run may open it. */
async function withChoices(step: Step, page: FormPage, answers: Answers): Promise<Step> {
  if (page.choices === undefined || !mayOpen(step, answers)) return step;
  const options = await page.choices(step.field.id);
  if (options.length === 0) return step;
  return plan([{ ...step.field, options: [...options] }], answers)[0] ?? step;
}

/**
 * Makes room in the form, with its own "Add", for each job and school the profile holds past the
 * numbered groups the form has (`entries.ts`), a press each, and plans the form again with
 * `planned`. A kind the form has no add button for is left, and so is the rest of one whose press
 * brought nothing, and one that's gone through in turn once the rest is filled (`addInTurn`).
 */
async function makeRoom(
  page: FormPage,
  steps: Step[],
  answers: Answers,
  {
    stopped,
    wait,
    planned,
  }: {
    stopped: () => boolean;
    wait: (ms: number) => Promise<void>;
    planned: (fields: readonly Field[]) => Step[];
  },
): Promise<Step[]> {
  const { profile } = answers;
  if (page.adds === undefined || page.add === undefined || profile === undefined) return steps;
  // A page whose buttons can't be read, or pressed, adds nothing: the run still fills the rest,
  // as a look that can't read them still reads the form.
  const adds = await page.adds().catch(() => []);
  const missing = entriesToAdd(
    steps.map((step) => step.field),
    profile,
    adds,
  );
  const press = (id: string) => page.add?.(id).catch(() => undefined);
  let added = 0;
  for (const kind of ['job', 'school'] as const) {
    const button = adds.find((each) => sectionKind(each.section) === kind);
    if (button !== undefined && page.putAway !== undefined && opensOne(button)) continue;
    for (let each = 0; button !== undefined && each < missing[kind].length; each += 1) {
      if (stopped() || (await press(button.id))?.done !== true) break;
      added += 1;
    }
  }
  return added === 0 ? steps : planned(await settledRead(page, wait));
}

/** How a run goes: how far apart its fills are, who hears of each, and whether to stop. */
export interface RunWay {
  /** Milliseconds between one field filled and the next; none, as fast as the page answers. */
  pace?: number;
  /** A field is about to be filled. */
  onFilling?: (step: CodeStep) => void;
  /**
   * A field was just filled, as its step planned it, and holds `value` now; `other` is that, where
   * it's a list's choice for a school it doesn't have.
   */
  onFilled?: (step: CodeStep, value: string, told: { other?: string }) => void;
  /** The resume or the cover letter was just attached to this step's field. */
  onAttached?: (step: Step, name: string) => void;
  /** A job or a school was just put into a form that takes them one at a time, whole. */
  onAdded?: (added: AddedEntry) => void;
  /** Asked before each field; true stops the run there. */
  stopped?: () => boolean;
  /** How the run waits out its pace; a test's own, to run without a clock. */
  wait?: (ms: number) => Promise<void>;
}

/** Why a planned fill didn't go in, as the page said. */
type Missed = Extract<FillResult, { done: false }>['why'];

/** A file a run tried to attach to a step's field: its name as the input holds it, or why not. */
type Attached = { step: Step; name: string } | { step: Step; why: Missed };

/** What a run did. */
export interface RunResult {
  /** The form as it was planned when the run began. */
  before: Step[];
  /** Each field the run filled, in order, with what it holds now. */
  filled: { step: CodeStep; value: string }[];
  /** Each planned fill that didn't go in, and why: the page refused it, say, or the person got there first. */
  missed: { step: CodeStep; why: Missed }[];
  /** The resume's field, where a run tried to attach it: the file's name, or why it didn't go in. */
  attached?: Attached;
  /** The cover letter's field, where a run tried to attach it, as `attached` says the resume's. */
  letter?: Attached;
  /**
   * The jobs and schools it put into a form that takes them one at a time, in order. Their fields
   * went with them, so they aren't in `filled`.
   */
  added?: AddedEntry[];
  /** The person stopped it before it had tried every field it planned. */
  stopped: boolean;
  /** The form read and planned again as the run left it: `stepsLeft` of this is what's still to do. */
  after: Step[];
}

const pause = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

/** Between two looks at a form that may still be changing, and how long that may go on. */
export const SETTLE_STEP = 400;
const SETTLE_LIMIT = 6000;

/** What each field holds, to tell one read of a form from the next. */
const holding = (fields: readonly Field[]) =>
  JSON.stringify(fields.map(({ id, value }) => [id, value]));

/**
 * The form once it has stopped changing. A site may read an attached resume itself and write
 * what it finds into the form (Lever does), a moment or a few seconds
 * later. So the form is read until two reads running hold the same, and that's what is planned
 * (`siteWrote`). A site slower than the wait between two reads can still write after, and then
 * its words replace fillfree's; a site's own signs that it's busy aren't read.
 */
export async function settledRead(
  page: FormPage,
  wait: (ms: number) => Promise<void>,
): Promise<readonly Field[]> {
  let last = await page.read();
  for (let waited = 0; waited < SETTLE_LIMIT; waited += SETTLE_STEP) {
    await wait(SETTLE_STEP);
    const now = await page.read();
    if (holding(now) === holding(last)) return now;
    last = now;
  }
  return last;
}

/** How many of a form's boxes for a resume or a cover letter have none yet. */
const toGive = (steps: readonly Step[]): number =>
  steps.filter((step) => step.by === 'upload').length;

/**
 * The form as it was left, once as many files as it was given (`given`) show in it that didn't in
 * the plan `before` them. A site may send a file off as it's put in and draw its box empty until
 * that's done (Teamtailor does), so a read before then would count the file as still to give. Read
 * again until each box has its file, for as long as a form is waited on to settle: a site that
 * never shows one is left as it reads.
 */
export async function withFiles(
  read: () => Promise<Step[]>,
  { before, left, given }: { before: readonly Step[]; left: Step[]; given: number },
  { wait, stopped = () => false }: Required<Pick<RunWay, 'wait'>> & Pick<RunWay, 'stopped'>,
): Promise<Step[]> {
  let after = left;
  const taking = () => toGive(after) > toGive(before) - given;
  for (let waited = 0; taking() && waited < SETTLE_LIMIT; waited += SETTLE_STEP) {
    if (stopped()) break;
    await wait(SETTLE_STEP);
    after = await read();
  }
  return after;
}

/** What a site wrote into a field, and what the field held before: nothing, or a calling code. */
interface Written {
  words: string;
  before: string;
}

/**
 * The words a site wrote into the form itself while the run waited on it: each field that was
 * empty when the run began and holds words once the form settled, by its ID. A phone's box on a
 * calling code alone is as empty as one with nothing in it (`codeAlone`). The person pressed
 * "Fill it" and the run was under way, so they're the site's, not the person's: its own reading
 * of the resume, which nobody checked, where the profile is what the person checked (SPEC 2.3).
 */
function siteWrote(began: readonly Field[], settled: readonly Field[]): Map<string, Written> {
  const wordsIn = (field: Field) => (codeAlone(field) === undefined ? field.value : '');
  const wrote = new Map<string, Written>();
  for (const now of settled) {
    const was = began.find(({ id }) => id === now.id);
    if (typeof was?.value !== 'string' || wordsIn(was) !== '') continue;
    const words = wordsIn(now);
    if (typeof words === 'string' && words !== '') wrote.set(now.id, { words, before: was.value });
  }
  return wrote;
}

/** What going through some of a form's steps did. */
type Went = Pick<RunResult, 'filled' | 'missed' | 'stopped'>;

/**
 * Fills each of these steps that code answers, one after another, opening a list where it may, and
 * over what the site wrote there itself (`written`).
 */
async function goThrough(
  page: FormPage,
  answers: Answers,
  steps: readonly Step[],
  { pace = 0, onFilling, onFilled, stopped = () => false, wait = pause }: RunWay,
  written?: ReadonlyMap<string, Written>,
): Promise<Went> {
  const filled: Went['filled'] = [];
  const missed: Went['missed'] = [];
  for (const planned of steps) {
    // Asked before anything is done to the page for this field: opening its list counts.
    if (stopped()) return { filled, missed, stopped: true };
    const step = await withChoices(planned, page, answers);
    if (step.by !== 'code') continue;
    onFilling?.(step);
    const result = await page.fill(step.field.id, step.fit, written?.get(step.field.id)?.words);
    if (!result.done) {
      missed.push({ step, why: result.why });
      continue;
    }
    filled.push({ step, value: result.value });
    onFilled?.(step, result.value, otherIn(step, result));
    if (pace > 0) await wait(pace);
  }
  return { filled, missed, stopped: false };
}

/** A step code answers, or may once its list is open. */
const forCode = (step: Step, answers: Answers) => step.by === 'code' || mayOpen(step, answers);

/** The fields of a plan that code had its go at, or that held something: not to be tried again. */
const pastIn = (steps: readonly Step[], answers: Answers): string[] =>
  steps
    .filter((step) => forCode(step, answers) || (step.by === 'nobody' && step.why !== 'locked'))
    .map((step) => step.field.id);

/**
 * The questions code can answer in `steps` that it couldn't in `had`, the form as it was planned
 * before an answer went in: one drawn only once another is answered (Greenhouse asks for a race
 * after "No" to Hispanic or Latino), or one that was locked, or had nothing to choose from.
 */
export function broughtUp(steps: readonly Step[], had: readonly Step[], answers: Answers): Step[] {
  const past = new Set(pastIn(had, answers));
  return steps.filter((step) => forCode(step, answers) && !past.has(step.field.id));
}

/** A question an answer brings up can bring up another: how many times that's followed. */
const MOST_FOLLOWED = 5;

/**
 * Fills the questions the answers just put in brought up (`broughtUp`), and what those bring up in
 * turn. `had` is the form as it was planned before those answers: nothing in it that code had its
 * go at, or that held something, is touched again. The form is read with `read` and planned with
 * `planned` each time round, and the last read is given back.
 */
export async function fillBroughtUp(
  page: FormPage,
  answers: Answers,
  had: readonly Step[],
  {
    read,
    planned,
    ...way
  }: RunWay & {
    read: () => Promise<readonly Field[]>;
    planned: (fields: readonly Field[]) => Step[];
  },
): Promise<Went & { fields: readonly Field[] }> {
  const seen = [...had];
  const went: Went = { filled: [], missed: [], stopped: false };
  let fields = await read();
  for (let round = 0; round < MOST_FOLLOWED; round += 1) {
    const steps = planned(fields);
    const next = broughtUp(steps, seen, answers);
    if (next.length === 0) break;
    seen.push(...steps);
    const { filled, missed, stopped } = await goThrough(page, answers, next, way);
    went.filled.push(...filled);
    went.missed.push(...missed);
    went.stopped = stopped;
    if (filled.length === 0) break;
    // Stopped, the form is read as it was left, with no wait for more.
    fields = await (stopped ? page.read() : read());
    if (stopped) break;
  }
  return { ...went, fields };
}

/**
 * Fills a form with what the person has told fillfree (SPEC 4.7; the practice run's loop, for a
 * form reached through its page): the form read and planned, then each field code answers filled
 * one after another, `pace` apart, with no model asked (SPEC 2.3), and then what those answers
 * brought up (`fillBroughtUp`). A list that shows its choices only once opened is opened where a
 * saved answer may be one of them, and planned again with them.
 * Where the form asks for a resume as a file and fillfree kept the person's, it's attached first,
 * then their cover letter for this job, where they kept one and the form asks for that. Where it
 * takes jobs and schools one at a time, they go in once the rest of it is filled (`addInTurn`).
 * A fill that doesn't go in is noted and the run goes on. What's left after, in the form read again, is the person's or a
 * model's. The run never submits anything: it only fills.
 */
export async function runOn(
  page: FormPage,
  answers: Answers,
  {
    pace = 0,
    onFilling,
    onFilled,
    onAttached,
    onAdded,
    stopped = () => false,
    wait = pause,
  }: RunWay = {},
): Promise<RunResult> {
  const began = await page.read();
  const before = plan(began, answers);
  let attached: RunResult['attached'];
  let letter: RunResult['letter'];
  let steps = before;
  // What the site wrote from the resume while the run waited on it: the profile's words go in
  // over exactly those, where the profile has some.
  let written = new Map<string, Written>();
  // Planned as the person left the form: a field that still holds exactly what the site wrote
  // is planned as it was before that, in every plan after the resume, one after an "Add" too.
  const asLeft = (each: Field): Field => {
    const wrote = written.get(each.id);
    return wrote?.words === each.value ? { ...each, value: wrote.before } : each;
  };
  /**
   * The form to tell its jobs and schools by: the site's words count where they name one of the
   * profile's, and where they name none, as a title it misread, it's as the person left it.
   */
  const naming = (fields: readonly Field[]) => {
    if (written.size === 0) return fields;
    const { of } = entriesOn(fields, answers.profile);
    return fields.map((each) => (of(each)?.index === undefined ? asLeft(each) : each));
  };
  const planned = (fields: readonly Field[]) => plan(fields.map(asLeft), answers, naming(fields));
  // The resume goes in first: what a site writes into the form from it must be there before
  // anything else is filled, or it would be written over fillfree's own fills.
  const resumeStep = before.find((step) => step.topic === 'resume' && mayAttach(step, answers));
  if (resumeStep !== undefined && page.attach !== undefined && answers.resume !== undefined) {
    if (stopped()) {
      return { before, filled: [], missed: [], stopped: true, after: before };
    }
    const result = await page.attach(resumeStep.field.id, answers.resume);
    if (result.done) {
      attached = { step: resumeStep, name: result.value };
      onAttached?.(resumeStep, result.value);
      const settled = await settledRead(page, wait);
      written = siteWrote(began, settled);
      steps = planned(settled);
    } else {
      attached = { step: resumeStep, why: result.why };
    }
  }
  // Then their cover letter for this job, where they kept one: one a form, as the resume.
  const letterStep = steps.find(
    (step) => step.topic === 'cover-letter' && mayAttach(step, answers),
  );
  if (letterStep !== undefined && page.attach !== undefined && answers.coverLetter !== undefined) {
    if (stopped()) {
      return {
        before,
        filled: [],
        missed: [],
        ...(attached === undefined ? {} : { attached }),
        stopped: true,
        after: steps,
      };
    }
    const result = await page.attach(letterStep.field.id, answers.coverLetter.file);
    letter = result.done
      ? { step: letterStep, name: result.value }
      : { step: letterStep, why: result.why };
    if (result.done) onAttached?.(letterStep, result.value);
  }
  // After the resume, which a site may make its own groups from, and before anything is filled.
  steps = await makeRoom(page, steps, answers, { stopped, wait, planned });
  const way = { pace, onFilling, onFilled, stopped, wait };
  const { adds, add, putAway } = page;
  const inTurn = adds !== undefined && add !== undefined && putAway !== undefined;
  /** All but the job or the school that's open, where those are gone through in turn. */
  const rest = (all: Step[]) => (inTurn ? all.filter(({ field }) => !inTheOpenOne(field)) : all);
  const went = await goThrough(page, answers, rest(steps), way, written);
  const turns =
    !inTurn || answers.profile === undefined
      ? undefined
      : await addInTurn({ read: page.read, adds, add, putAway }, answers.profile, {
          planned,
          asItIs: (fields) => plan(fields, answers),
          naming,
          goThrough: (some, told) =>
            goThrough(page, answers, some, { stopped, wait, onFilled: told }, written),
          onFilled,
          onAdded: async (added) => {
            onAdded?.(added);
            if (pace > 0) await wait(pace);
          },
          stopped,
        });
  // What went in may have brought up more to answer, a moment later on some pages.
  const more =
    went.stopped || turns?.stopped === true || went.filled.length === 0
      ? undefined
      : await fillBroughtUp(page, answers, steps, {
          ...way,
          read: () => settledRead(page, wait),
          planned: (fields) => rest(planned(fields)),
        });
  const read = async () => plan(await page.read(), answers);
  const left = more === undefined ? await read() : plan(more.fields, answers);
  const given = [attached, letter].filter((file) => file !== undefined && 'name' in file).length;
  return {
    before,
    filled: [...went.filled, ...(turns?.filled ?? []), ...(more?.filled ?? [])],
    missed: [...went.missed, ...(turns?.missed ?? []), ...(more?.missed ?? [])],
    ...(attached === undefined ? {} : { attached }),
    ...(letter === undefined ? {} : { letter }),
    ...(turns === undefined || turns.added.length === 0 ? {} : { added: turns.added }),
    stopped: went.stopped || turns?.stopped === true || more?.stopped === true,
    after: await withFiles(read, { before, left, given }, { wait, stopped }),
  };
}
