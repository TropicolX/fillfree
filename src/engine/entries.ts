import { sameCompany } from '../companies/names';
import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import { classify } from './classify';
import { degreeLevel } from './degrees';
import { holdsValue, plain } from './fit';
import { nearSchools, otherAmong } from './schools';

/*
 * A job or a school a form asks about a part at a time, in a numbered group: "Work Experience 2",
 * "Education 1". Workday enters work history this way, by the public descriptions its stand-in is
 * built from. Each group is the entry of the profile it names already, or else the next of them in
 * the profile's order (`entriesOn`), and each of its fields a part of that entry: a job's title,
 * never the person's current one; a job's location, never where the person lives.
 */

/** A numbered group of a form, by its kind and its number on the form, counted from 1. */
interface Numbered {
  kind: 'job' | 'school';
  number: number;
}

/**
 * Which of the profile's jobs or schools a numbered group is, counted from 0; none where the
 * profile has no more of them, or the group names one it doesn't have.
 */
export interface Entry {
  kind: Numbered['kind'];
  index: number | undefined;
}

const JOB_GROUP =
  /^(?:work experience|experience|employment|employment history|work history|job|position) (\d+)$/;
const SCHOOL_GROUP = /^(?:education|school|qualification) (\d+)$/;

/** A field's numbered group, by its words and number; nothing for a field in no such group. */
export function numberedOf(field: Field): Numbered | undefined {
  const group = plain(field.group).trim();
  const job = JOB_GROUP.exec(group)?.[1];
  if (job !== undefined) return { kind: 'job', number: Number(job) };
  const school = SCHOOL_GROUP.exec(group)?.[1];
  if (school !== undefined) return { kind: 'school', number: Number(school) };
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

/** Asks for a job's title. */
const TITLE = /\b(title|position|role)\b/;
/** Asks who a job was for. */
const COMPANY = /\b(company|employer|organi[sz]ation)\b/;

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
  [TITLE, (job) => job.title],
  [COMPANY, (job) => job.company],
];

/** Asks for the school itself, by name. */
const SCHOOL_NAME = /\b(school|university|college|institution)\b/;
/** Asks for the degree taken there. */
const DEGREE = /\b(degree|qualification)\b/;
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
  [DEGREE, (school) => school.degree],
];

/**
 * The profile's words for a field in an entry's group: the part of that job or school its label
 * asks for. Nothing where the profile has no such entry or no words for the part, or the label
 * asks for something not here yet: a date the form doesn't say how to write, a grade. Those are
 * the person's. Whether it's the current job is a box (`asksIfCurrent`), planned on its own.
 */
export function entryWords(field: Field, entry: Entry, profile: Profile): string | undefined {
  if (entry.index === undefined) return undefined;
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
  return askedPart(field, SCHOOL_PARTS) === SCHOOL_NAME;
}

/** The words of the first part a field's label asks for. */
function askedPart(field: Field, parts: readonly (readonly [RegExp, unknown])[]) {
  const asked = plain(field.label);
  return parts.find(([part]) => part.test(asked))?.[0];
}

/** What a field shows it holds: its words, or those of the choice made in it; nothing where empty. */
function heldIn(field: Field): string {
  if (!holdsValue(field)) return '';
  const chosen = field.options.find((option) => option.chosen)?.label;
  return chosen ?? (typeof field.value === 'string' ? field.value : '');
}

/**
 * Whether what a field in a group holds is this entry's: nothing where it can't be told, as a
 * date, or the words the profile leaves out. A title is the job's only word for word, since a
 * person may have been "Deckhand" and "Senior Deckhand" at one company.
 */
function saysJob(field: Field, held: string, job: Job): boolean | undefined {
  const part = askedPart(field, JOB_PARTS);
  if (part === TITLE && job.title !== '') return plain(held) === plain(job.title);
  if (part === COMPANY && job.company !== '') return sameCompany(held, job.company);
  return undefined;
}

/** As `saysJob`. A school's choice for one its list doesn't have names none. */
function saysSchool(field: Field, held: string, school: School): boolean | undefined {
  const part = askedPart(field, SCHOOL_PARTS);
  if (part === SCHOOL_NAME && school.institution !== '' && otherAmong([held]) === undefined) {
    return nearSchools([held], school.institution).length > 0;
  }
  // One school may be there twice, once for each degree: only a level both are known by tells.
  if (part !== DEGREE) return undefined;
  const [level, theirs] = [degreeLevel(held), degreeLevel(school.degree)];
  return level === undefined || theirs === undefined ? undefined : level === theirs;
}

/** Which of the profile's entries each numbered group of a form is, and those it has none for. */
export interface EntriesOn {
  /** The entry a field's group is; nothing for a field in no numbered group. */
  of: (field: Field) => Entry | undefined;
  /** The entries no group is, by their place in the profile. */
  left: { job: readonly number[]; school: readonly number[] };
}

/**
 * Which entry of the profile each numbered group of a form is. A group that names a job or a
 * school already is that one, whatever its number: a site may list them its own way, and the
 * person may have opened one of theirs to change it. The groups that name none are the entries
 * left, in the profile's order.
 *
 * A group that names one the profile doesn't have is nobody's, so nothing of another entry goes
 * in it. It still takes the place of one: a site's own reading of a resume may have a job in other
 * words, and one added twice is worse than one left to add by hand.
 */
export function entriesOn(form: readonly Field[], profile: Profile | undefined): EntriesOn {
  const jobs = placed(form, 'job', profile?.experience ?? [], saysJob);
  const schools = placed(form, 'school', profile?.education ?? [], saysSchool);
  return {
    of: (field) => {
      const numbered = numberedOf(field);
      if (numbered === undefined) return undefined;
      const { kind, number } = numbered;
      return { kind, index: (kind === 'job' ? jobs : schools).at.get(number) };
    },
    left: { job: jobs.left, school: schools.left },
  };
}

/** The entry each numbered group of one kind is, by the group's number, and the entries left. */
function placed<T>(
  form: readonly Field[],
  kind: Numbered['kind'],
  entries: readonly T[],
  says: (field: Field, held: string, entry: T) => boolean | undefined,
): { at: ReadonlyMap<number, number>; left: number[] } {
  const groups = new Map<number, Field[]>();
  for (const field of form) {
    const numbered = numberedOf(field);
    if (numbered?.kind !== kind) continue;
    groups.set(numbered.number, [...(groups.get(numbered.number) ?? []), field]);
  }
  /** What a group holds that says it's an entry, or that it isn't. */
  const said = (number: number, entry: T): boolean[] =>
    (groups.get(number) ?? []).flatMap((field) => {
      const held = heldIn(field);
      return (held === '' ? undefined : says(field, held, entry)) ?? [];
    });
  const at = new Map<number, number>();
  const left = new Map(entries.entries());
  const others: number[] = [];
  const unnamed: number[] = [];
  // Every number to the last one counts, though a page may not show the group of each.
  for (let number = 1; number <= Math.max(0, ...groups.keys()); number += 1) {
    if (entries.every((entry) => said(number, entry).length === 0)) {
      unnamed.push(number);
      continue;
    }
    const could = [...left].flatMap(([index, entry]) => {
      const all = said(number, entry);
      return all.length > 0 && all.every(Boolean) ? [{ index, says: all.length }] : [];
    });
    const most = Math.max(...could.map((each) => each.says));
    const best = could.filter((each) => each.says === most).map(({ index }) => index);
    // Two alike, as a job held twice, are told apart by the group's number alone.
    const own = best.includes(number - 1) ? number - 1 : best.length === 1 ? best[0] : undefined;
    if (own === undefined) others.push(number);
    else {
      at.set(number, own);
      left.delete(own);
    }
  }
  for (const number of others) {
    const near = [...left].find(([, entry]) => said(number, entry).includes(true))?.[0];
    const taken = near ?? (left.has(number - 1) ? number - 1 : [...left.keys()][0]);
    if (taken !== undefined) left.delete(taken);
  }
  for (const number of unnamed) {
    const [next] = left.keys();
    if (next === undefined) break;
    at.set(number, next);
    left.delete(next);
  }
  return { at, left: [...left.keys()] };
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
 * The profile's jobs and schools a form has no group for yet, in the profile's order (`entriesOn`).
 * None of a kind the form already asks about outside a numbered group, as an "Education" block
 * shown from the start: which entry that is can't be told, and another group would be one too many.
 */
export function entriesToAdd(
  fields: readonly Field[],
  profile: Profile,
): { job: readonly Job[]; school: readonly School[] } {
  const unnumbered = new Set(
    fields.filter((field) => numberedOf(field) === undefined).map(askedKind),
  );
  const { left } = entriesOn(fields, profile);
  const missing = <T>(kind: Entry['kind'], entries: readonly T[]) =>
    unnumbered.has(kind) ? [] : entries.filter((_, index) => left[kind].includes(index));
  return {
    job: missing('job', profile.experience),
    school: missing('school', profile.education),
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
