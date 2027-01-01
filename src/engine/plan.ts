import { keptFor, type Kept } from '../bank/kept';
import { leftoverFor, leftoverTyped, workedFor, type Theirs } from '../companies/leftover';
import { wordsFor, type CompanyHere } from '../companies/here';
import type { Standing } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { withEveryJob } from '../profiles/every-job';
import type { Profile } from '../profiles/profile';
import { assessmentIn, type Assessment } from '../questions/assessment';
import { heardOption, howHeardIn, type Heard } from '../questions/heard';
import { classify, isNeverGuessed, type Topic } from './classify';
import {
  asksForDate,
  asksForDescription,
  asksForEnd,
  asksIfCurrent,
  asksWhichSchool,
  entriesOn,
  entryWords,
  type EntriesOn,
  type Entry,
} from './entries';
import { dialFit, fit, holdsValue, lacksItsCode, type Fit } from './fit';
import { profileValue } from './profile-values';
import { keptWords } from './kept-words';
import { asksOfThePast } from './now-or-wanted';
import { savedFit, savedRange } from './saved-fit';
import { fitSchool } from './schools';
import { workedHere } from './worked-here';
import { monthsWith, yearsAsked, yearsWords } from './years';

/** A file as a message carries one: its name, its media type and its bytes in base64. */
export interface FileToAttach {
  name: string;
  type: string;
  data: string;
}

/** What the person has told fillfree, for the engine to answer a form with. */
export interface Answers {
  /** The resume profile this application uses, if there is one. */
  profile: Profile | undefined;
  /** There may be one: it couldn't be read. */
  profileUnread?: boolean;
  /**
   * Every resume profile they have, where they can be read: what's true is shared (SPEC 4.14), so
   * a years question counts the jobs on all of them (`withEveryJob`). Left out, only the profile
   * in use is counted.
   */
  profiles?: readonly Profile[];
  /** The answers saved on "answer once" (SPEC 4.1, step 5). */
  saved: readonly Standing[];
  /** Where they can already work, as "answer once" listed it; null until they say. */
  workIn: readonly string[] | null;
  /** When "right away" counts from: now, unless a test says otherwise. */
  today?: Date;
  /**
   * Every country or region the job is posted in, as codes, where fillfree could tell them all
   * from the employer's board: a question about the right to work that names no country is
   * answered for these. Left out where they aren't known.
   */
  jobIn?: readonly string[];
  /** The profile's resume as a file, where fillfree kept it, for a form that asks for one. */
  resume?: FileToAttach;
  /**
   * Their cover letter for this job, where they kept one (SPEC 4.6), for a form that asks for one
   * as a file: the file, how many words it holds, and whether their profile or the posting has
   * changed since it was written. Left out where the job isn't known.
   */
  coverLetter?: { file: FileToAttach; words: number; changed: boolean };
  /**
   * Where fillfree found the job, for "how did you hear about us?" (SPEC 4.14): left out where it
   * didn't, as on a page the person found themselves, and the question is theirs.
   */
  heard?: Heard;
  /**
   * The answers the person kept from forms, by each question's words (SPEC 4.2), where this fill
   * may use them as the person's own: the side panel's does, and their AI's runs, there and in
   * the queue. Left out, as the practice form leaves them, such a question is the person's.
   */
  kept?: readonly Kept[];
  /**
   * The company this application is for, where fillfree knows it (SPEC 4.14's company names): an
   * answer kept from it marks where it names it, and a kept answer that names another has this
   * one's name swapped in, or isn't filled where this one's name isn't known.
   */
  company?: CompanyHere;
  /**
   * Whose names count where an answer is checked before it's sent (SPEC 4.14's company names):
   * the companies they're applying to, and those they've worked at. Left out, none is checked.
   */
  theirs?: Theirs;
}

/** What the engine does with a field. */
type Outcome =
  /**
   * Code fills it, from the profile or a saved answer, with no model call (SPEC 2.3): one of
   * "answer once", or one kept from a form, where the fill uses those; or from where fillfree
   * found the job ("job"). One kept from a form says so, with the company it was for.
   */
  | { by: 'code'; from: 'profile' | 'saved' | 'job'; fit: Fit; kept?: KeptFrom }
  /**
   * The person answers it: a never-guessed question with no saved answer for it (SPEC 2.4), a
   * value the profile doesn't hold, or one the field can't take, as a phone's box that starts on
   * a calling code can't take a number with none (`no-code`).
   */
  | {
      by: 'person';
      why: 'never-guessed' | 'missing' | 'no-fit' | 'no-code';
      /** What they saved that its field can't take, where which part to give is theirs to choose. */
      saved?: string;
      /** It's on a job or a course they have or had, so nothing saved says it (`asksOfThePast`). */
      isPast?: true;
    }
  /**
   * The person does it: an assessment, a take-home task, a timed test or an answer to record (SPEC
   * 2.4: "fillfree doesn't do them, and hands them to the person"). Nothing of fillfree's goes in:
   * no model's draft, no saved or kept answer, no profile value, no file.
   */
  | { by: 'person'; why: 'assessment'; assessment: Assessment }
  /** Left for the model: an open question, or a field the engine can't place. */
  | { by: 'model' }
  /** The resume or the cover letter, attached as a file. */
  | { by: 'upload' }
  /**
   * Left as it is: locked, holding something already, or already saying the answer: a job's
   * "I currently work here" unticked for a job that has ended, or the "To" of the one they're in.
   */
  | { by: 'nobody'; why: 'locked' | 'filled' | 'answered' };

/**
 * Where an answer kept from a form that code puts in was given: the company its words named as
 * the one they were for, as they wrote it, where they named one (SPEC 2.4: every answer shows
 * which entry it came from).
 */
export interface KeptFrom {
  company?: string;
  /** The bank entry that keeps it, for the entry to name the application (SPEC 4.14). */
  entryId?: string;
}

/** What happens to one field of a form, and why. */
export type Step = { field: Field; topic: Topic } & Outcome;

/** A field in a numbered job's or school's group, filled from that entry of the profile. */
function entryStep(field: Field, entry: Entry, answers: Answers): Step {
  const topic = entry.kind === 'job' ? 'work-history' : 'education-history';
  const job = entry.kind === 'job' ? answers.profile?.experience[entry.index ?? -1] : undefined;
  // A job's "I currently work here": ticked for the job the profile has no end for, and left
  // unticked, which already says so, for one that has ended.
  if (entry.kind === 'job' && asksIfCurrent(field)) {
    if (job === undefined) return { field, topic, by: 'person', why: 'missing' };
    return job.current
      ? { field, topic, by: 'code', from: 'profile', fit: { kind: 'tick', sure: true } }
      : { field, topic, by: 'nobody', why: 'answered' };
  }
  // The job they're in has no end: its "To" left empty says so.
  if (job?.current === true && asksForEnd(field))
    return { field, topic, by: 'nobody', why: 'answered' };
  const words =
    answers.profile === undefined ? undefined : entryWords(field, entry, answers.profile);
  if (words === undefined) return { field, topic, by: 'person', why: 'missing' };
  const which = entry.kind === 'school' && asksWhichSchool(field);
  const fitted = which ? fitSchool(field, words) : fit(field, words);
  if (fitted === undefined) return { field, topic, by: 'person', why: 'no-fit' };
  return { field, topic, by: 'code', from: 'profile', fit: fitted };
}

/**
 * A question left to the person or to a model, answered with what they kept for the same
 * question, where the fill uses kept answers and the words fit the field. Only where the form
 * asks it in words of its own, as an answer is kept (`keptWords`): never into a past job's or a
 * school's group, nor into two fields asked alike, nor a tick. An open question
 * they answered before goes in as they approved it, but for the company's name, so no model
 * writes it again and auto-submit may send it (SPEC 2.4).
 */
function keptStep(step: Step, answers: Answers, form: readonly Field[]): Step | undefined {
  const theirs = step.by === 'model' || (step.by === 'person' && step.why !== 'assessment');
  if (!theirs || answers.kept === undefined) return undefined;
  // Where fillfree found the job says how they heard of it, not an answer kept from another
  // form: a list that shows its choices once open is opened for it.
  if (step.topic === 'how-heard' && answers.heard !== undefined) return undefined;
  const words = keptWords(step.field, form);
  const given = words === undefined ? undefined : keptFor(words, answers.kept);
  // Their words for this company: never another's name, nor their own past at it, nor another
  // company they're applying to, which are left to them to put right.
  const reused =
    given === undefined ? undefined : wordsFor(given, answers.company, workedFor(answers));
  const fitted = reused === undefined ? undefined : fit(step.field, reused);
  return fitted === undefined || leftoverTyped(step.field, fitted, leftoverFor(answers)).length > 0
    ? undefined
    : {
        field: step.field,
        topic: step.topic,
        by: 'code',
        from: 'saved',
        fit: fitted,
        kept: {
          ...(given?.company === undefined ? {} : { company: given.company }),
          ...(given?.entryId === undefined ? {} : { entryId: given.entryId }),
        },
      };
}

function stepFor(field: Field, answers: Answers, form: readonly Field[], entries: EntriesOn): Step {
  const step = ownStep(field, answers, form, entries);
  return keptStep(step, answers, form) ?? step;
}

function ownStep(field: Field, answers: Answers, form: readonly Field[], entries: EntriesOn): Step {
  const { topic } = classify(field, form);
  if (field.locked) return { field, topic, by: 'nobody', why: 'locked' };
  if (holdsValue(field)) return { field, topic, by: 'nobody', why: 'filled' };
  // An assessment is the person's to do, whatever else its words ask for (SPEC 2.4).
  const assessment = assessmentIn(field);
  if (assessment !== undefined)
    return { field, topic, by: 'person', why: 'assessment', assessment };
  const entry = entries.of(field);
  // In a job's or a school's group, a never-guessed question is about that entry: a past job's
  // "Start Date" or "Starting Salary" isn't when the person could start now, nor the pay they
  // ask for, so no saved answer goes in. It's the person's, as never-guessed.
  if (isNeverGuessed(topic) && entry !== undefined) {
    return asksForDate(field)
      ? entryStep(field, entry, answers)
      : { field, topic, by: 'person', why: 'never-guessed' };
  }
  // What they'd like never answers for what they have: what they earn now, or when the job they
  // have began, is theirs to say.
  if (asksOfThePast(field, topic, form)) {
    return { field, topic, by: 'person', why: 'never-guessed', isPast: true };
  }
  // A never-guessed question takes a saved answer or the person's, never a model's (SPEC 2.4).
  if (isNeverGuessed(topic)) {
    const fitted = savedFit(
      field,
      topic,
      answers.saved,
      answers.workIn,
      answers.today,
      answers.jobIn,
    );
    if (fitted !== undefined) return { field, topic, by: 'code', from: 'saved', fit: fitted };
    const range = topic === 'salary' ? savedRange(answers.saved) : undefined;
    return {
      ...{ field, topic, by: 'person', why: 'never-guessed' },
      ...(range === undefined ? {} : { saved: range }),
    };
  }
  if (topic === 'resume' || topic === 'cover-letter') return { field, topic, by: 'upload' };
  if (topic === 'how-heard') return heardStep(field, answers);
  // A part of a job or a school in a numbered group is that entry's, never the person's own:
  // a job's location isn't where they live, nor its title their current one. A text area for a
  // role's description is that part too; an open question that names no part is still one.
  if (entry !== undefined && (topic !== 'question' || asksForDescription(field, entry))) {
    return entryStep(field, entry, answers);
  }
  if (topic === 'years') return yearsStep(field, answers);
  if (topic === 'worked-here') return workedHereStep(field, answers);
  if (topic === 'question' || topic === 'unknown') return { field, topic, by: 'model' };
  const value = answers.profile === undefined ? undefined : profileValue(topic, answers.profile);
  if (value === undefined) return { field, topic, by: 'person', why: 'missing' };
  const fitted =
    topic === 'phone-code'
      ? dialFit(field, value.value, value.dialFor)
      : topic === 'school'
        ? fitSchool(field, value.value)
        : fit(field, value.value);
  if (fitted === undefined) {
    const why = lacksItsCode(field, value.value) ? 'no-code' : 'no-fit';
    return { field, topic, by: 'person', why };
  }
  // A place typed into a list of the site's own goes with its parts, to be picked by them.
  const place =
    fitted.kind === 'text' && field.kind === 'combobox' && value.place !== undefined
      ? { place: value.place }
      : {};
  return {
    field,
    topic,
    by: 'code',
    from: 'profile',
    fit: { ...fitted, ...place, sure: fitted.sure && value.sure },
  };
}

/**
 * "How did you hear about us?", answered from where fillfree found the job: its words in a box,
 * or the option that says it. Where fillfree didn't find it, or no option says it, it's the
 * person's: never a model's guess.
 */
function heardStep(field: Field, { heard }: Answers): Step {
  const topic = 'how-heard';
  if (heard === undefined) return { field, topic, by: 'person', why: 'missing' };
  // A list that shows its choices only once it's open: typed words wouldn't say what its options
  // do, so a run opens it and chooses (`mayOpen`).
  if (field.kind === 'combobox' && field.options.length === 0) {
    return { field, topic, by: 'person', why: 'no-fit' };
  }
  const option = field.options.length === 0 ? undefined : heardOption(field.options, heard);
  // In the words of the language it's asked in (SPEC 4.14).
  const fitted: Fit | undefined =
    field.options.length === 0
      ? fit(field, heard.words[howHeardIn(field.label.toLowerCase()) ?? 'en'])
      : option === undefined
        ? undefined
        : { kind: 'option', option, sure: true };
  return fitted === undefined
    ? { field, topic, by: 'person', why: 'no-fit' }
    : { field, topic, by: 'code', from: 'job', fit: fitted };
}

/**
 * A years question, answered from the dates of the jobs on all their resumes (SPEC 4.14's skill
 * check: "never overstate"; what's true is shared): the whole years they have in a box, though the
 * form asks for more; the range that holds them; a yes only where they have the years asked for.
 * Where no resume can date it, or the field would say more than they have, it's the person's:
 * never a model's guess.
 */
function yearsStep(field: Field, answers: Answers): Step {
  const topic = 'years';
  const asked = yearsAsked(field.label);
  const months =
    asked === undefined
      ? undefined
      : monthsWith(
          withEveryJob(answers.profile, answers.profiles),
          asked,
          answers.today ?? new Date(),
        );
  if (months === undefined) return { field, topic, by: 'person', why: 'missing' };
  const words = yearsWords(field, months);
  const fitted = words === undefined ? undefined : fit(field, words);
  return fitted === undefined
    ? { field, topic, by: 'person', why: 'no-fit' }
    : { field, topic, by: 'code', from: 'profile', fit: fitted };
}

/**
 * Whether they've worked at the company the application is for, from the companies on their
 * resumes (`workedHere`). A question about another one ("a government agency") is left as one
 * that names no topic is.
 */
function workedHereStep(field: Field, answers: Answers): Step {
  const { profile } = answers;
  const known = profile !== undefined || answers.theirs !== undefined;
  const now = profile?.experience.filter((job) => job.current).map((job) => job.company);
  const answer = workedHere(
    field,
    answers.company,
    known ? { ever: workedFor(answers), ...(now === undefined ? {} : { now }) } : undefined,
  );
  if ('notHere' in answer) return { field, topic: 'unknown', by: 'model' };
  const topic = 'worked-here';
  if ('left' in answer) return { field, topic, by: 'person', why: answer.left };
  return { field, topic, by: 'code', from: 'profile', fit: answer.fit };
}

/**
 * What happens to each field of a form: code fills what the profile and the saved
 * answers say, with no model call (SPEC 2.3); the never-guessed questions with no saved answer
 * and the assessments are the person's (2.4); open questions and fields the engine can't place
 * are left for the model; the resume and cover letter are uploads; and nothing locked or filled
 * already is touched. `form` is the form as it stands, for fields planned as if they were empty: a
 * job or a school it names already is known by that.
 */
export function plan(
  fields: readonly Field[],
  answers: Answers,
  form: readonly Field[] = fields,
): Step[] {
  const entries = entriesOn(form, answers.profile);
  return fields.map((field) => stepFor(field, answers, fields, entries));
}

/** How many of a form's fields are left for the model once code has done what it can. */
export const forTheModel = (steps: readonly Step[]): number =>
  steps.filter((step) => step.by === 'model').length;
