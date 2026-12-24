import {
  Certification,
  Education,
  Experience,
  Language,
  Project,
  ProfileLink,
  Skill,
  type Profile,
} from '../../profiles/profile';
import { readDate } from '../../resume/dates';
import { isEmailAddress, isWebAddress, NOT_A_WEB_ADDRESS, NOT_AN_EMAIL } from '../addresses';
import { linkKind } from '../../resume/parse';

/*
 * Fixing a doubt on "check your profile" (SPEC 4.1, step 3): the fields a doubt is fixed with,
 * what they hold now, what's wrong with what the person wrote, and the profile with their values
 * in it.
 */

/**
 * One field of a fix: its name in the values, its label, and the most it holds. A date takes the
 * forms resumes write ("2019", "Apr 2019"); "still" is a checkbox, "true" when it's on; "tags" is
 * the profile's skills, each one the person can remove, kept as their ids, a line each; "points" is
 * a role's, degree's or project's points, each one the person can change or remove, and more they
 * can add, kept as a list in JSON, since a point holds any character a line can.
 */
export interface FixField {
  name: string;
  label: string;
  /** The most characters it holds; for points, each point's most. */
  max: number;
  /** For points, how many it holds at most. */
  maxItems?: number;
  multiline?: boolean;
  /** Holds long values, such as an email address, so it takes twice a field's room. */
  long?: boolean;
  kind?: 'date' | 'still' | 'tags' | 'points';
  /** What to say when it's left empty, for a value a profile can't keep empty. */
  required?: string;
}

/**
 * A role or degree, a part of one or the whole, named by its id: `experience.experience-1.dates`,
 * or `experience.experience-1` for the line that shows it; or a project, certification, language
 * or link's whole line: `links.link-0`.
 */
const ENTRY =
  /^(experience|education|projects|certifications|languages|links)\.([^.]+)(?:\.(title|degree|dates))?$/;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A date as a person reads it: "2021", or "Apr 2021". */
export function dateOf(value: string): string {
  const [year = '', month] = value.split('-');
  const name = month === undefined ? undefined : MONTHS[Number(month) - 1];
  return name === undefined ? year : `${name} ${year}`;
}

const DATE_FORMS = 'Write a year, like 2019, or a month and year, like Apr 2019.';

const NAME: FixField = { name: 'fullName', label: 'Name', max: 200 };
const EMAIL: FixField = { name: 'email', label: 'Email', max: 320, long: true };
const PHONE: FixField = { name: 'phone', label: 'Phone', max: 50 };
const PLACE: FixField[] = [
  { name: 'city', label: 'City', max: 120 },
  { name: 'region', label: 'Region', max: 120 },
  { name: 'country', label: 'Country', max: 120 },
];
const ROLE: FixField[] = [
  { name: 'title', label: 'Role', max: 200 },
  { name: 'company', label: 'Company', max: 200 },
];
const DEGREE: FixField[] = [
  { name: 'degree', label: 'Degree', max: 200 },
  { name: 'field', label: 'Field of study', max: 200 },
  { name: 'institution', label: 'School', max: 200 },
];
const DATES: FixField[] = [
  { name: 'start', label: 'From', max: 20, kind: 'date' },
  { name: 'end', label: 'To', max: 20, kind: 'date' },
];
const STILL: FixField = { name: 'current', label: 'I still work here', max: 5, kind: 'still' };
/** Read for a role besides its names and dates: where it was, and what the resume said of it. */
const LOCATION: FixField = { name: 'location', label: 'Location', max: 200 };
const DESCRIPTION: FixField = { name: 'summary', label: 'Description', max: 2000, multiline: true };
/** A degree's class or score: "First Class", "3.8 GPA". */
const GRADE: FixField = { name: 'grade', label: 'Grade', max: 100 };
/**
 * The points of a role, degree or project, the lines under it on the resume: as many as a profile
 * keeps for one (30 for a role, 20 for a degree or a project), each as long as it keeps one.
 */
const pointsField = (maxItems: number): FixField => ({
  name: 'highlights',
  label: 'Bullets',
  max: 1000,
  maxItems,
  kind: 'points',
});
/**
 * What each of these lists' editors holds: all a profile keeps for a project (its name, link, dates,
 * description and points) or a certification (its name, issuer, date, credential ID and link); a
 * language's name and level; a link's address.
 */
const NAMED: Partial<Record<string, FixField[]>> = {
  projects: [
    { name: 'name', label: 'Project', max: 200, required: 'Write the project’s name.' },
    { name: 'url', label: 'Link', max: 2048, long: true },
    ...DATES,
    DESCRIPTION,
    pointsField(20),
  ],
  certifications: [
    { name: 'name', label: 'Certification', max: 200, required: 'Write the certification’s name.' },
    { name: 'issuer', label: 'Issuer', max: 200 },
    { name: 'date', label: 'Date', max: 20, kind: 'date' },
    { name: 'credentialId', label: 'Credential ID', max: 200 },
    { name: 'url', label: 'Link', max: 2048, long: true },
  ],
  languages: [
    { name: 'name', label: 'Language', max: 100, required: 'Write the language.' },
    { name: 'proficiency', label: 'Level', max: 100 },
  ],
  links: [{ name: 'url', label: 'Link', max: 2048, long: true, required: NOT_A_WEB_ADDRESS }],
};

/**
 * The fields a doubt is fixed with, or a line edited with: "contact" is the whole contact line, and
 * a role's or degree's id alone is its whole line. Nothing, when it can't be changed here.
 */
export function fixFieldsFor(field: string): FixField[] | undefined {
  if (field === 'contact') return [NAME, EMAIL, PHONE, ...PLACE];
  if (field === 'contact.fullName') return [NAME];
  if (field === 'contact.email') return [EMAIL];
  if (field === 'contact.phone') return [PHONE];
  if (field === 'contact.location') return PLACE;
  if (field === 'headline') return [{ name: 'headline', label: 'Headline', max: 200 }];
  if (field === 'skills') return [{ name: 'skills', label: 'Skills', max: 0, kind: 'tags' }];
  // Skills added where fillfree found none: one or a few, with commas or new lines between.
  if (field === 'skills.new') {
    const required = 'Write a skill, or a few with commas between.';
    const label = 'Skills, with commas between';
    return [{ name: 'skills', label, max: 2000, multiline: true, required }];
  }
  if (field === 'summary') {
    return [{ name: 'summary', label: 'Summary', max: 5000, multiline: true }];
  }
  const [, list, , part] = ENTRY.exec(field) ?? [];
  if (list === undefined) return undefined;
  const named = NAMED[list];
  if (named !== undefined) return part === undefined ? named : undefined;
  // A degree has no "still going": its end is simply left out.
  if (part === 'dates') return list === 'experience' ? [...DATES, STILL] : DATES;
  if (part !== undefined) return list === 'experience' ? ROLE : DEGREE;
  // A whole line holds everything read for it.
  return list === 'experience'
    ? [...ROLE, LOCATION, ...DATES, STILL, DESCRIPTION, pointsField(30)]
    : [...DEGREE, GRADE, ...DATES, pointsField(20)];
}

/** What a doubted field is called, in a word: "Name", "Place", "Role", "Dates". */
const kindOf = (field: string): string | undefined =>
  field === 'contact.location'
    ? 'Place'
    : field.endsWith('.dates')
      ? 'Dates'
      : fixFieldsFor(field)?.[0]?.label;

/**
 * What a doubt is about, to say before it on a line with more than one, so none is matched to its
 * highlight by order alone: "Name", "Role and dates". Never the words themselves, which are on the
 * highlighter over it, and nothing where the doubt says it, as "The dates were unclear" does.
 */
export function aboutDoubt(doubt: string, fields: readonly string[]): string | undefined {
  const kinds = fields.flatMap((field) => kindOf(field) ?? []);
  const says = (kind: string) => doubt.toLowerCase().includes(kind.toLowerCase());
  if (kinds.length === 0 || kinds.every(says)) return undefined;
  const said = kinds.map((kind, index) => (index === 0 ? kind : kind.toLowerCase()));
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(said);
}

/** The role or degree a doubt names, if the profile still has it. */
function entryOf(profile: Profile, field: string) {
  const [, list, id] = ENTRY.exec(field) ?? [];
  if (list === 'experience') return profile.experience.find((role) => role.id === id);
  if (list === 'education') return profile.education.find((degree) => degree.id === id);
  return undefined;
}

/** The points of the role, degree or project a line names: none for one being added. */
function pointsOf(profile: Profile, field: string): readonly string[] {
  const [, list, id] = ENTRY.exec(field) ?? [];
  const lists: Partial<Record<string, readonly { id: string; highlights: string[] }[]>> = {
    experience: profile.experience,
    education: profile.education,
    projects: profile.projects,
  };
  return lists[list ?? '']?.find((each) => each.id === id)?.highlights ?? [];
}

/** The project, certification, language or link a line names, if the profile still has it. */
function namedOf(profile: Profile, field: string) {
  const [, list, id] = ENTRY.exec(field) ?? [];
  const lists: Partial<Record<string, readonly { id: string }[]>> = {
    projects: profile.projects,
    certifications: profile.certifications,
    languages: profile.languages,
    links: profile.links,
  };
  return lists[list ?? '']?.find((each) => each.id === id);
}

/** The prefix a list's entries' ids take: "project-0", "link-2". */
const ID_PREFIX = {
  experience: 'experience',
  education: 'education',
  projects: 'project',
  certifications: 'certification',
  languages: 'language',
  links: 'link',
} as const;

/** A list an entry can be added to, with the editor its lines use. */
export type AddableList = keyof typeof ID_PREFIX;

/**
 * The field of an entry to add, by an id no entry has had: one an entry just removed had would let
 * "Undo" find it taken and drop the entry it brings back. Made once, when "Add" is pressed.
 */
export function newEntryField(list: AddableList): string {
  return `${list}.${ID_PREFIX[list]}-${crypto.randomUUID().slice(0, 8)}`;
}

/** The longest a skill's name is: one longer is a sentence. */
export const SKILL_LONGEST = 100;

/** What's said of a skill too long to be one: likely a few written without commas. */
export const SKILL_TOO_LONG = `A skill is ${String(SKILL_LONGEST)} characters at most: put commas between them.`;

/** The names written in a field of skills, as commas part them. */
export const skillsIn = (text: string): string[] =>
  text
    .split(',')
    .map((each) => each.trim())
    .filter((each) => each !== '');

/** What a fix holds a line each, as skills' ids are, without the empty ones. */
export const linesOf = (text: string): string[] => text.split('\n').filter((line) => line !== '');

/** Skills added by name at the end of the profile's, each once, however it's written. */
function addSkills(profile: Profile, names: readonly string[]): void {
  const known = new Set(profile.skills.map(({ name }) => name.toLowerCase()));
  for (const name of names.map((each) => each.trim())) {
    if (name === '' || name.length > SKILL_LONGEST || known.has(name.toLowerCase())) continue;
    known.add(name.toLowerCase());
    profile.skills.push(Skill.parse({ id: `skill-${crypto.randomUUID().slice(0, 8)}`, name }));
  }
}

/** Points as a fix holds them: a list in JSON, or nothing when there are none. */
export const pointsText = (points: readonly string[]): string =>
  points.length === 0 ? '' : JSON.stringify(points);

/** The points a fix holds, as they're written there, an empty one too. */
export function pointsIn(text: string): string[] {
  if (text === '') return [];
  const list: unknown = JSON.parse(text);
  return Array.isArray(list) ? list.filter((each): each is string => typeof each === 'string') : [];
}

/** What the fields hold now, to start the fix from. */
export function valuesFor(profile: Profile, field: string): Record<string, string> {
  if (field === 'skills') return { skills: profile.skills.map(({ id }) => id).join('\n') };
  const entry = entryOf(profile, field);
  const current = entry !== undefined && 'current' in entry && entry.current;
  // What a line's dates are read from: its role or degree, or its project.
  const dated = entry ?? profile.projects.find(({ id }) => field === `projects.${id}`);
  const { location, ...contact } = profile.contact;
  const source: Record<string, unknown> = field.startsWith('contact')
    ? { ...contact, ...location }
    : field === 'headline' || field === 'summary'
      ? profile
      : (entry ?? namedOf(profile, field) ?? {});
  return Object.fromEntries(
    (fixFieldsFor(field) ?? []).map(({ name, kind }) => {
      if (name === 'start') return [name, dated?.start == null ? '' : dateOf(dated.start)];
      if (name === 'end') return [name, current || dated?.end == null ? '' : dateOf(dated.end)];
      if (kind === 'still') return [name, current ? 'true' : ''];
      if (kind === 'points') return [name, pointsText(pointsOf(profile, field))];
      const value = source[name];
      // A certification's one date, as a person reads it.
      if (name === 'date') return [name, typeof value === 'string' ? dateOf(value) : ''];
      return [name, typeof value === 'string' ? value : ''];
    }),
  );
}

/**
 * What's wrong with the values, by field, in the person's words: a date fillfree can't read, an end
 * before its start, an email or a web address that isn't one, or a name left empty that a profile
 * can't keep empty. Nothing, when they can go in.
 */
export function checkFix(
  field: string,
  values: Readonly<Record<string, string>>,
): Record<string, string> {
  const names = new Set((fixFieldsFor(field) ?? []).map(({ name }) => name));
  const errors: Record<string, string> = {};
  if (names.has('start')) {
    const still = values['current'] === 'true';
    const [start, end] = (['start', 'end'] as const).map((name) => {
      const text = (values[name] ?? '').trim();
      if (text === '' || (name === 'end' && still)) return undefined;
      const date = readDate(text);
      if (date === undefined) errors[name] = DATE_FORMS;
      return date;
    });
    if (start !== undefined && end !== undefined) {
      const length = Math.min(start.length, end.length);
      if (start.slice(0, length) > end.slice(0, length))
        errors['end'] = 'This comes before the start.';
    }
  }
  const email = (values['email'] ?? '').trim();
  if (names.has('email') && email !== '' && !isEmailAddress(email)) errors['email'] = NOT_AN_EMAIL;
  const url = (values['url'] ?? '').trim();
  if (names.has('url') && url !== '' && !isWebAddress(url)) errors['url'] = NOT_A_WEB_ADDRESS;
  const date = (values['date'] ?? '').trim();
  if (names.has('date') && date !== '' && readDate(date) === undefined) errors['date'] = DATE_FORMS;
  for (const { name, required } of fixFieldsFor(field) ?? []) {
    if (required !== undefined && (values[name] ?? '').trim() === '') errors[name] = required;
  }
  // Skills to add hold at least one, and none longer than a skill can be, so none is lost without
  // a word.
  if (field === 'skills.new') {
    const pieces = (values['skills'] ?? '')
      .split(/[,\n]/)
      .map((each) => each.trim())
      .filter((each) => each !== '');
    if (pieces.length === 0) errors['skills'] = 'Write a skill, or a few with commas between.';
    else if (pieces.some((each) => each.length > SKILL_LONGEST)) errors['skills'] = SKILL_TOO_LONG;
  }
  // A skill written in "Add a skill" and not yet added is kept at "Done", so it's checked as one.
  if (
    field === 'skills' &&
    skillsIn(values['adding'] ?? '').some((each) => each.length > SKILL_LONGEST)
  ) {
    errors['adding'] = SKILL_TOO_LONG;
  }
  // A whole role or degree is named: it can't be kept, or added, with dates alone.
  const [, list, , part] = ENTRY.exec(field) ?? [];
  const blank = (...names: string[]) => names.every((name) => (values[name] ?? '').trim() === '');
  if (part === undefined && list === 'experience' && blank('title', 'company')) {
    errors['title'] = 'Write the role or the company.';
  }
  if (part === undefined && list === 'education' && blank('degree', 'field', 'institution')) {
    errors['degree'] = 'Write the degree, the field or the school.';
  }
  return errors;
}

/**
 * A link's kind once its address changes: what the new address says it is, though a portfolio
 * stays one when the new address says no more than "a website".
 */
function kindAfter(
  kind: Profile['links'][number]['kind'],
  url: string,
): Profile['links'][number]['kind'] {
  const read = linkKind(url);
  return read === 'website' && (kind === 'portfolio' || kind === 'other') ? kind : read;
}

/** The dates a fix's "from" and "to" hold, as a profile keeps them: none for what can't be read. */
const datesOf = (start = '', end = '') => ({
  start: readDate(start) ?? null,
  end: readDate(end) ?? null,
});

/** The profile with the person's values in the fields a doubt is fixed with, trimmed. */
export function applyFix(
  profile: Profile,
  field: string,
  values: Readonly<Record<string, string>>,
): Profile {
  const fields = fixFieldsFor(field) ?? [];
  const names = new Set(fields.map(({ name }) => name));
  const given = Object.fromEntries(
    Object.entries(values)
      .filter(([name]) => names.has(name) && name !== 'highlights')
      .map(([name, value]) => [name, value.trim()]),
  );
  // A point is a line: a break pasted into one is a space, and a point left empty is gone. Only a
  // fix that has the points has them to give.
  const most = fields.find(({ kind }) => kind === 'points')?.maxItems;
  const held = values['highlights'];
  const points =
    most === undefined || held === undefined
      ? undefined
      : pointsIn(held)
          .map((point) => point.replace(/\s*[\r\n]+\s*/g, ' ').trim())
          .filter((point) => point !== '')
          .slice(0, most);
  const next = structuredClone(profile);
  if (field === 'skills.new') {
    addSkills(next, (given['skills'] ?? '').split(/[,\n]/));
    return next;
  }
  if (field === 'skills') {
    // The skills kept are the ones still listed, then those added, and one written in "Add a
    // skill" and not yet added, as what's typed before "Done" is kept.
    const kept = new Set(linesOf(values['skills'] ?? ''));
    next.skills = next.skills.filter(({ id }) => kept.has(id));
    addSkills(next, [...linesOf(values['added'] ?? ''), ...skillsIn(values['adding'] ?? '')]);
    return next;
  }
  if (field.startsWith('contact')) {
    for (const name of ['fullName', 'email', 'phone'] as const) {
      if (name in given) next.contact[name] = given[name] ?? '';
    }
    for (const name of ['city', 'region', 'country'] as const) {
      if (name in given) next.contact.location[name] = given[name] ?? '';
    }
    return next;
  }
  if (field === 'headline' || field === 'summary') {
    Object.assign(next, given);
    return next;
  }
  // A link's kind says which of a form's fields it goes in, so a new address reads it again.
  const link = next.links.find(({ id }) => field === `links.${id}`);
  if (link !== undefined) {
    const url = given['url'];
    if (url !== undefined && url !== link.url) {
      link.kind = kindAfter(link.kind, url);
      link.url = url;
    }
    return next;
  }
  const named = namedOf(next, field);
  if (named !== undefined) {
    const { start, end, date, ...words } = given;
    Object.assign(named, words, points === undefined ? {} : { highlights: points });
    // A project's dates, and a certification's, read as a role's are; only a fix that gives them
    // changes them.
    const project = next.projects.find((each) => each === named);
    if (project && (start !== undefined || end !== undefined)) {
      Object.assign(project, datesOf(start, end));
    }
    const certification = next.certifications.find((each) => each === named);
    if (certification && date !== undefined) certification.date = readDate(date) ?? null;
    return next;
  }
  // An entry added, the list's first or one more: made once its name, or a link's address, is
  // written.
  const [, list, id = ''] = ENTRY.exec(field) ?? [];
  const name = given['name'] ?? '';
  const url = given['url'] ?? '';
  if (list === 'links' && url !== '') {
    next.links.push(ProfileLink.parse({ id, url, kind: linkKind(url) }));
    return next;
  }
  if (name !== '') {
    if (list === 'projects') {
      const { url = '', summary = '', start, end } = given;
      const dates = datesOf(start, end);
      next.projects.push(Project.parse({ id, name, url, summary, ...dates, highlights: points }));
    }
    if (list === 'certifications') {
      const { issuer = '', credentialId = '', date = '' } = given;
      next.certifications.push(
        Certification.parse({ id, name, issuer, credentialId, url, date: readDate(date) ?? null }),
      );
    }
    if (list === 'languages') {
      next.languages.push(Language.parse({ id, name, proficiency: given['proficiency'] ?? '' }));
    }
  }
  // A role or degree added: made once it's named, then filled as one edited is.
  const written = (...names: string[]) => names.some((each) => (given[each] ?? '') !== '');
  if (entryOf(next, field) === undefined) {
    if (list === 'experience' && written('title', 'company')) {
      next.experience.push(Experience.parse({ id, title: '', company: '' }));
    }
    if (list === 'education' && written('degree', 'field', 'institution')) {
      next.education.push(Education.parse({ id, institution: '' }));
    }
  }
  const entry = entryOf(next, field);
  if (!entry) return next;
  const { start, end, current, ...words } = given;
  Object.assign(entry, words);
  if (points !== undefined) entry.highlights = points;
  if (names.has('start')) {
    const still = current === 'true';
    entry.start = readDate(start ?? '') ?? null;
    entry.end = still ? null : (readDate(end ?? '') ?? null);
    if ('current' in entry) entry.current = still;
  }
  return next;
}

/** The lists a line's entry can be removed from, and what "Remove" calls one of theirs. */
const REMOVABLE = {
  experience: 'this role',
  education: 'this degree',
  projects: 'this project',
  certifications: 'this certification',
  languages: 'this language',
  links: 'this link',
} as const;
type RemovableList = keyof typeof REMOVABLE;
const isRemovable = (list: string | undefined): list is RemovableList =>
  list !== undefined && list in REMOVABLE;

/** An entry taken out of its list, and where it was, so "Undo" can put it back. */
export interface Removed {
  list: RemovableList;
  entry: { id: string };
  index: number;
}

/**
 * What "Remove" calls the entry a field names, a part of it or the whole: "this role" for
 * `experience.experience-1.dates`. Nothing, for a field whose entry can't be removed here.
 */
export function removalOf(field: string): string | undefined {
  const [, list] = ENTRY.exec(field) ?? [];
  return isRemovable(list) ? REMOVABLE[list] : undefined;
}

/** The profile without the entry a field names, and that entry, to put back; nothing if it's gone. */
export function removeEntry(
  profile: Profile,
  field: string,
): { profile: Profile; removed: Removed } | undefined {
  const [, list, id] = ENTRY.exec(field) ?? [];
  if (!isRemovable(list)) return undefined;
  const next = structuredClone(profile);
  const entries: { id: string }[] = next[list];
  const index = entries.findIndex((each) => each.id === id);
  const [entry] = index < 0 ? [] : entries.splice(index, 1);
  return entry === undefined ? undefined : { profile: next, removed: { list, entry, index } };
}

/** The profile with a removed entry back where it was, unless one with its id is there again. */
export function restoreEntry(profile: Profile, { list, entry, index }: Removed): Profile {
  const next = structuredClone(profile);
  const entries: { id: string }[] = next[list];
  if (!entries.some(({ id }) => id === entry.id)) {
    entries.splice(Math.min(index, entries.length), 0, structuredClone(entry));
  }
  return next;
}
