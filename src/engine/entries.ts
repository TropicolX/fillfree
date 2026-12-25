import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import { classify } from './classify';
import { plain } from './fit';

/*
 * A job or a school a form asks about a part at a time, in a numbered group: "Work Experience 2",
 * "Education 1". Workday enters work history this way, by the public descriptions its stand-in is
 * built from. Each group is the profile's entry of that number, in the profile's order, and each
 * of its fields a part of that entry: a job's title, never the person's current one; a job's
 * location, never where the person lives.
 */

/** Which of the profile's jobs or schools a numbered group is, counted from 0. */
export interface Entry {
  kind: 'job' | 'school';
  index: number;
}

const JOB_GROUP =
  /^(?:work experience|experience|employment|employment history|work history|job|position) (\d+)$/;
const SCHOOL_GROUP = /^(?:education|school|qualification) (\d+)$/;

/** The entry a field's group is, by its words and number; nothing for a field in no such group. */
export function entryOf(field: Field): Entry | undefined {
  const group = plain(field.group).trim();
  const job = JOB_GROUP.exec(group)?.[1];
  if (job !== undefined) return { kind: 'job', index: Number(job) - 1 };
  const school = SCHOOL_GROUP.exec(group)?.[1];
  if (school !== undefined) return { kind: 'school', index: Number(school) - 1 };
  return undefined;
}

type Job = Profile['experience'][number];
type School = Profile['education'][number];

/** Words that ask for what a job was: its description, the person's own words for it. */
const DESCRIPTION = /\b(description|responsibilities|duties|summary|achievements)\b/;

/** Words that ask where something is. */
const PLACE = /\b(location|city)\b/;
/** A label that asks when an entry began, or ended: "From", "Start Date"; "To", "End Date". */
const FROM = /^(?:from|from date|date from|start|start date|started)$/;
const TO = /^(?:to|to date|date to|end|end date|ended|until)$/;

/**
 * The part of a job a label asks for, and its words in the profile. The first that the label
 * names is the part, so one naming two asks for the more particular: "Role Description" for the
 * description, "Company Location" for the place.
 */
const JOB_PARTS: readonly (readonly [RegExp, (job: Job) => string])[] = [
  [FROM, (job) => job.start ?? ''],
  // A job they're in has no end: its "To" stays empty, and its "I currently work here" box is
  // ticked (`asksIfCurrent`).
  [TO, (job) => (job.current ? '' : (job.end ?? ''))],
  [DESCRIPTION, (job) => job.summary || job.highlights.join('\n')],
  [PLACE, (job) => job.location],
  [/\b(title|position|role)\b/, (job) => job.title],
  [/\b(company|employer|organi[sz]ation)\b/, (job) => job.company],
];

/** Asks for the school itself, by name. */
const SCHOOL_NAME = /\b(school|university|college|institution)\b/;
/**
 * The part of a school a label asks for, and its words in the profile. The profile keeps no
 * school's place, so "School Location" is the person's to give.
 */
const SCHOOL_PARTS: readonly (readonly [RegExp, (school: School) => string])[] = [
  [FROM, (school) => school.start ?? ''],
  [TO, (school) => school.end ?? ''],
  [PLACE, () => ''],
  [/\b(field of study|major|discipline|subject)\b/, (school) => school.field],
  [SCHOOL_NAME, (school) => school.institution],
  [/\b(degree|qualification)\b/, (school) => school.degree],
];

/**
 * The profile's words for a field in an entry's group: the part of that job or school its label
 * asks for. Nothing where the profile has no such entry or no words for the part, or the label
 * asks for something not here yet: a date the form doesn't say how to write, a grade. Those are
 * the person's. Whether it's the current job is a box (`asksIfCurrent`), planned on its own.
 */
export function entryWords(field: Field, entry: Entry, profile: Profile): string | undefined {
  // A date goes where the form says how to write one: a date or month field, a list of its
  // own, or a box for words whose placeholder says ("MM/YYYY"). In any other box it'd be a guess.
  // A list counts once its choices are there to say it: one with none yet would only be typed
  // into.
  const listed =
    ['select', 'choice', 'listbox'].includes(field.kind) ||
    (field.kind === 'combobox' && field.options.length > 0);
  const unwritten =
    asksForDate(field) &&
    !listed &&
    !['date', 'month'].includes(field.kind) &&
    field.limits.format === undefined;
  if (unwritten) return undefined;
  const asked = plain(field.label);
  const words =
    entry.kind === 'job'
      ? partOf(asked, JOB_PARTS, profile.experience[entry.index])
      : partOf(asked, SCHOOL_PARTS, profile.education[entry.index]);
  return words === undefined || words.trim() === '' ? undefined : words;
}

/** Whether a field in a school's group asks for the school itself, by name. */
export function asksWhichSchool(field: Field): boolean {
  const asked = plain(field.label);
  return SCHOOL_PARTS.find(([part]) => part.test(asked))?.[0] === SCHOOL_NAME;
}

/**
 * Whether a field in an entry's group asks when that entry began or ended: a job's "Start Date"
 * is the job's, not when the person could start now, so it's filled from the entry though the
 * classifier takes it for the never-guessed start date.
 */
export const asksForDate = (field: Field): boolean => {
  const asked = plain(field.label).trim();
  return FROM.test(asked) || TO.test(asked);
};

/** Whether a field asks when an entry ended: "To", "End Date". */
export const asksForEnd = (field: Field): boolean => TO.test(plain(field.label).trim());

/**
 * A box that asks whether a job is the one the person is in now, as its whole label: "I currently
 * work here", "This is my current job", "Current". Only the whole label, since a box that only
 * names the current job asks something else, often a consent: "May we contact your current
 * employer?", "I do not currently work here".
 */
const CURRENT =
  /^(?:i (?:currently |still )?work here|i (?:m|am) (?:currently |still )?(?:working|employed) here|(?:currently|still) work(?:ing)? here|(?:this is )?(?:my )?current (?:job|role|position|employer)|current(?:ly)?(?: employed)?)$/;

/** Whether a field is a lone box asking whether a job is the one the person is in now. */
export const asksIfCurrent = (field: Field): boolean =>
  (field.kind === 'checkbox' || field.kind === 'switch') && CURRENT.test(plain(field.label).trim());

/**
 * Whether a field the classifier took for an open question asks for a job's description, as a
 * text area for "Role Description" does. Any other open question in a job's group is still one,
 * though it names the role: "What did you enjoy most about this role?"
 */
export const asksForDescription = (field: Field, entry: Entry): boolean =>
  entry.kind === 'job' && DESCRIPTION.test(plain(field.label));

function partOf<T>(
  asked: string,
  parts: readonly (readonly [RegExp, (entry: T) => string])[],
  entry: T | undefined,
): string | undefined {
  if (entry === undefined) return undefined;
  const part = parts.find(([words]) => words.test(asked));
  return part?.[1](entry);
}

const JOB_SECTION =
  /^(?:work experience|experience|employment|employment history|work history|jobs?|positions?)$/;
const SCHOOL_SECTION = /^(?:education|schools?|qualifications?)$/;

/** What a form's add button adds, by its section's words: a job, a school, or neither. */
export function sectionKind(section: string): Entry['kind'] | undefined {
  const words = plain(section).trim();
  if (JOB_SECTION.test(words)) return 'job';
  if (SCHOOL_SECTION.test(words)) return 'school';
  return undefined;
}

/** The topics that ask about a job or a school outside a numbered group. */
const KIND_OF_TOPIC: Partial<Record<string, Entry['kind']>> = {
  'current-company': 'job',
  'current-title': 'job',
  'latest-company': 'job',
  'latest-title': 'job',
  school: 'school',
  degree: 'school',
  'field-of-study': 'school',
  'graduation-date': 'school',
};

/** Which kind of entry a field outside a numbered group asks about, by its group or its topic. */
const askedKind = (field: Field): Entry['kind'] | undefined =>
  sectionKind(field.group) ?? KIND_OF_TOPIC[classify(field).topic];

/**
 * The profile's jobs and schools a form has no group for yet, in the profile's order: those past
 * the highest numbered group of their kind on the form. None of a kind the form already asks
 * about outside a numbered group, as an "Education" block shown from the start: which entry
 * that is can't be told, and another group would be one too many.
 */
export function entriesToAdd(
  fields: readonly Field[],
  profile: Profile,
): { job: readonly Job[]; school: readonly School[] } {
  const room = { job: 0, school: 0 };
  const unnumbered = new Set<Entry['kind']>();
  for (const field of fields) {
    const entry = entryOf(field);
    if (entry !== undefined) room[entry.kind] = Math.max(room[entry.kind], entry.index + 1);
    else {
      const kind = askedKind(field);
      if (kind !== undefined) unnumbered.add(kind);
    }
  }
  return {
    job: unnumbered.has('job') ? [] : profile.experience.slice(room.job),
    school: unnumbered.has('school') ? [] : profile.education.slice(room.school),
  };
}

/**
 * The entries a run adds to a form: those it has no group for, of a kind it has an add button
 * for. As `makeRoom` in `run.ts` presses them, so the panel can say so before a run.
 */
export function entriesAdded(
  fields: readonly Field[],
  profile: Profile,
  adds: readonly { section: string }[],
): { job: readonly Job[]; school: readonly School[] } {
  const missing = entriesToAdd(fields, profile);
  const has = (kind: Entry['kind']) => adds.some((each) => sectionKind(each.section) === kind);
  return { job: has('job') ? missing.job : [], school: has('school') ? missing.school : [] };
}

/** A job or a school in a line, as a row of what goes in names it: "Deckhand, Ystad Ferries". */
export const entryLine = (entry: Job | School): string =>
  'institution' in entry
    ? [[entry.degree, entry.field].filter(Boolean).join(' '), entry.institution]
        .filter(Boolean)
        .join(', ')
    : [entry.title, entry.company].filter(Boolean).join(', ');
