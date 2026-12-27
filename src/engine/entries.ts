import { sameCompany } from '../companies/names';
import type { AddButton } from '../page/fill/adds';
import type { EntryLine } from '../page/sites/entries';
import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import { classify } from './classify';
import { degreeLevel } from './degrees';
import { holdsValue, plain } from './fit';
import { nearSchools, otherAmong, schoolAmong } from './schools';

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
  return askedPart(field.label, SCHOOL_PARTS) === SCHOOL_NAME;
}

/** The words of the first part a label asks for. */
function askedPart(label: string, parts: readonly (readonly [RegExp, unknown])[]) {
  const asked = plain(label);
  return parts.find(([part]) => part.test(asked))?.[0];
}

/** Words a label may put around the one thing it asks for: "Employer’s Name", "Position Held". */
const AROUND = new Set(['name', 'job', 'held', 'attended', 'of', 'or', 'and', 'the', 'your', 's']);

/**
 * Whether a label asks for a part and nothing else: "School or University". Only what's answered to
 * one of these names an entry: "May we contact this employer?" and "Company Phone" are about it.
 */
const asksOnlyFor = (part: RegExp, label: string): boolean => {
  const asked = plain(label);
  return part.test(asked) && asked.split(' ').every((word) => part.test(word) || AROUND.has(word));
};

/** The words a field holds, a list's those of its choice; nothing where it's still to answer. */
const heldIn = (field: Field): string =>
  holdsValue(field) && typeof field.value === 'string' ? field.value : '';

/** A part of a job or a school a form holds: its label, and its words, or none yet. */
interface Part {
  label: string;
  held: string;
}

/** What a part a group holds says of an entry: that it's the one, could be it, or isn't. */
type Says = 'same' | 'near' | 'other';

const sameOr = (same: boolean): Says => (same ? 'same' : 'other');

/**
 * What a part a group holds says of a job: nothing where it can't be told, as from a date, or
 * the words the profile leaves out. A title is the job's only word for word, since a person may
 * have been "Deckhand" and "Senior Deckhand" at one company.
 */
function saysJob({ label, held }: Part, job: Job): Says | undefined {
  const { title, company } = job;
  if (asksOnlyFor(TITLE, label) && title !== '') return sameOr(plain(held) === plain(title));
  if (asksOnlyFor(COMPANY, label) && company !== '') return sameOr(sameCompany(held, company));
  return undefined;
}

/**
 * As `saysJob`. A school with a name like theirs could be theirs or another one ("Saltmarsh State
 * University"), and a list's choice for one it doesn't have names none.
 */
function saysSchool({ label, held }: Part, school: School): Says | undefined {
  if (asksOnlyFor(SCHOOL_NAME, label)) {
    const { institution } = school;
    if (institution === '' || otherAmong([held]) !== undefined) return undefined;
    if (schoolAmong([held], institution) !== undefined) return 'same';
    return nearSchools([held], institution).length > 0 ? 'near' : 'other';
  }
  // One school may be there twice, once for each degree: only a level both are known by tells.
  if (askedPart(label, SCHOOL_PARTS) !== DEGREE) return undefined;
  const [level, theirs] = [degreeLevel(held), degreeLevel(school.degree)];
  return level === undefined || theirs === undefined ? undefined : sameOr(level === theirs);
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
 *
 * Where a form takes them one at a time, those that are in already are lines of words: each is a
 * group too, before the one that's open. That one is the last entry left, not the first, where it
 * names none: such a form puts each new one on top, so the newest goes in last. `lines` are those
 * that are in, for a form with none open.
 */
export function entriesOn(
  form: readonly Field[],
  profile: Profile | undefined,
  lines: Partial<Record<Entry['kind'], readonly EntryLine[]>> = {},
): EntriesOn {
  const groupsOf = (kind: Entry['kind']) => {
    const groups = new Map<number, Part[]>();
    const fields = form.filter((field) => numberedOf(field)?.kind === kind);
    const inAlready = fields.find((field) => field.lines !== undefined)?.lines ?? lines[kind] ?? [];
    for (const [index, line] of inAlready.entries()) {
      groups.set(
        index + 1,
        line.map(({ label, value }) => ({ label, held: value })),
      );
    }
    for (const field of fields) {
      const number = numberedOf(field)?.number ?? 0;
      const part = { label: field.label, held: heldIn(field) };
      groups.set(number, [...(groups.get(number) ?? []), part]);
    }
    return groups;
  };
  /** The number of the one that's open. */
  const openOf = (kind: Entry['kind']) => {
    const open = form.find(
      (field) => field.lines !== undefined && numberedOf(field)?.kind === kind,
    );
    return open === undefined ? undefined : numberedOf(open)?.number;
  };
  const jobs = placed(groupsOf('job'), profile?.experience ?? [], saysJob, openOf('job'));
  const schools = placed(
    groupsOf('school'),
    profile?.education ?? [],
    saysSchool,
    openOf('school'),
  );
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
  groups: ReadonlyMap<number, readonly Part[]>,
  entries: readonly T[],
  says: (part: Part, entry: T) => Says | undefined,
  open?: number,
): { at: ReadonlyMap<number, number>; left: number[] } {
  /** What a group's parts say of an entry. */
  const said = (number: number, entry: T): Says[] =>
    (groups.get(number) ?? []).flatMap((part) =>
      part.held === '' ? [] : (says(part, entry) ?? []),
    );
  const at = new Map<number, number>();
  const left = new Map(entries.entries());
  /** The entries left that the most of what a group holds says it is, with nothing saying it isn't. */
  const bestFor = (number: number) => {
    const could = [...left].flatMap(([index, entry]) => {
      const all = said(number, entry);
      return all.length > 0 && all.every((each) => each === 'same') ? [{ index, all }] : [];
    });
    const most = Math.max(0, ...could.map(({ all }) => all.length));
    const best = could.filter(({ all }) => all.length === most).map(({ index }) => index);
    return { number, most, best };
  };
  const place = (number: number, index: number) => {
    at.set(number, index);
    left.delete(index);
  };
  const naming = [...groups.keys()].filter((number) =>
    entries.some((entry) => said(number, entry).length > 0),
  );
  const toPlace = () => naming.filter((number) => !at.has(number)).map(bestFor);
  // Those that can be only one entry first, and of those the ones that say the most: each one
  // placed may settle another.
  const surest = () =>
    toPlace()
      .toSorted((one, other) => other.most - one.most)
      .find(({ best }) => best.length === 1);
  for (let next = surest(); next !== undefined; next = surest()) {
    for (const index of next.best) place(next.number, index);
  }
  // Then those that can be none, each taking the place of one, as every group does: an entry is
  // left for the form's "Add" only where there's no group for it.
  const passed = new Set<number>();
  const others = toPlace().flatMap(({ number, best }) => (best.length === 0 ? [number] : []));
  for (const number of others) {
    const near = [...left].flatMap(([index, entry]) =>
      said(number, entry).some((each) => each !== 'other') ? [index] : [],
    );
    const could = near.length > 0 ? near : [...left.keys()];
    const taken = could.includes(number - 1) ? number - 1 : could[0];
    if (taken !== undefined) left.delete(taken);
    passed.add(number);
  }
  // Then the rest by their numbers, in the profile's order: those that name none, and one that could
  // be a few, as a job held twice, where its number's is one of them. So each stays the same once
  // its words are in, and any other is the person's, in the place of one it could be: which of the
  // few it is would be a guess. Every number to the last one counts, though a page may not show the
  // group of each.
  const last = Math.max(0, ...groups.keys());
  for (let number = 1; number <= last && left.size > 0; number += 1) {
    const next = number === open ? [...left.keys()].at(-1) : [...left.keys()][0];
    if (next === undefined || at.has(number) || passed.has(number)) continue;
    const { best } = bestFor(number);
    if (!naming.includes(number) || best.includes(next)) place(number, next);
    else left.delete(best[0] ?? next);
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

/** What's told of a form's add button here (`AddButton`, in page/fill/adds.ts). */
type Adds = Pick<AddButton, 'section' | 'lines'>;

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
 * `adds` are the form's add buttons, which say what's in already where it takes one at a time.
 */
export function entriesToAdd(
  fields: readonly Field[],
  profile: Profile,
  adds: readonly Adds[] = [],
): { job: readonly Job[]; school: readonly School[] } {
  const unnumbered = new Set(
    fields.filter((field) => numberedOf(field) === undefined).map(askedKind),
  );
  const linesOf = (kind: Entry['kind']) =>
    adds.find(({ section }) => sectionKind(section) === kind)?.lines;
  const { left } = entriesOn(fields, profile, { job: linesOf('job'), school: linesOf('school') });
  const missing = <T>(kind: Entry['kind'], entries: readonly T[]) =>
    unnumbered.has(kind) ? [] : entries.filter((_, index) => left[kind].includes(index));
  return {
    job: missing('job', profile.experience),
    school: missing('school', profile.education),
  };
}

/**
 * The entries a run adds to a form: those it has no group for, of a kind it has an add button
 * for. As a run presses them (`makeRoom` in `run.ts`, `addInTurn` in `in-turn.ts`), so the panel can
 * say so before it. None of a kind that has one open the run can't put away, on a form that takes
 * them one at a time, as there's no opening another till then: one that isn't the profile's, or one
 * with a part it needs among those left for the person (`forThem`).
 */
export function entriesAdded(
  fields: readonly Field[],
  profile: Profile,
  adds: readonly Adds[],
  forThem: readonly Field[] = [],
): { job: readonly Job[]; school: readonly School[] } {
  const missing = entriesToAdd(fields, profile, adds);
  const { of } = entriesOn(fields, profile);
  const inTheOpen = (kind: Entry['kind']) => (field: Field) =>
    field.lines !== undefined && of(field)?.kind === kind;
  const canAdd = (kind: Entry['kind']) =>
    adds.some((each) => sectionKind(each.section) === kind) &&
    !fields.filter(inTheOpen(kind)).some((field) => of(field)?.index === undefined) &&
    !forThem.filter(inTheOpen(kind)).some(({ required }) => required);
  return { job: canAdd('job') ? missing.job : [], school: canAdd('school') ? missing.school : [] };
}

/** A job or a school in a line, as a row of what goes in names it: "Deckhand, Ystad Ferries". */
export const entryLine = (entry: Job | School): string =>
  'institution' in entry
    ? [[entry.degree, entry.field].filter(Boolean).join(' '), entry.institution]
        .filter(Boolean)
        .join(', ')
    : [entry.title, entry.company].filter(Boolean).join(', ');
