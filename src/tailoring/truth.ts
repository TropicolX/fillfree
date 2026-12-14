import { compared, flat } from '../ai/backed';
import { settledOf } from '../bank/disagreements';
import type { BankEntry } from '../bank/entry';
import { monthsWith } from '../engine/years';
import { span } from '../jobs/fit/profile-text';
import type { Profile } from '../profiles/profile';

/*
 * What's true where a tailored resume's line sits (SPEC 2.4 and 4.14): every resume profile and
 * the bank's confirmed facts, narrowed to the part of the resume the line is in. A job's line
 * is held to what they've said about that job, so a skill from the skills list never lands in a
 * job that didn't use it.
 */

type Job = Profile['experience'][number];
type Project = Profile['projects'][number];

/**
 * Where a line of a tailored resume sits: the summary, or one of the profile's jobs or projects,
 * a line from a story in the bank among them.
 */
export type Place = { part: 'summary' } | { part: 'job' | 'project'; id: string };

/** What's known about the person, all of it true (SPEC 2.4). */
export interface Known {
  /** The profile being tailored. */
  profile: Profile;
  /** Every resume profile, the one being tailored among them. */
  profiles: readonly Profile[];
  /** The whole bank, on every shelf, whatever profile each entry is for. */
  entries: readonly BankEntry[];
  /** Today, which a job they're still in runs to. */
  now: Date;
}

/** What's true where a line sits: what the person has said, and facts they haven't confirmed. */
export interface Truth {
  said: string[];
  unconfirmed: string[];
}

/** Whether two names are one: case, spacing, curly quotes and dashes aside. */
const same = (a: string, b: string) => compared(flat(a)) === compared(flat(b));

/** What an entry holds as true: its confirmed facts, or its words where it has no facts. */
const toldBy = (entry: BankEntry): string[] =>
  entry.facts.length > 0
    ? entry.facts.filter(({ confirmed }) => confirmed).map(({ text }) => text)
    : [entry.words];

/** Facts of an entry's that the person hasn't confirmed. */
const doubted = (entry: BankEntry): string[] =>
  entry.facts.filter(({ confirmed }) => !confirmed).map(({ text }) => text);

/** The years in a date range, as written ("2019", "2024"). */
const yearsOf = (...dates: (string | null)[]) =>
  dates.flatMap((date) => (date === null ? [] : [date.slice(0, 4)]));

/** The whole years some jobs ran, from their dates, any overlap once, as `monthsWith` counts. */
function yearsRun(profile: Profile, jobs: readonly Job[], now: Date, skill?: string): string[] {
  const months = monthsWith(
    { ...profile, experience: [...jobs] },
    skill === undefined ? { of: 'all-work' } : { of: 'skill', skill },
    now,
  );
  return months === undefined ? [] : [String(Math.floor(months / 12))];
}

/** Every profile, the one being tailored as it's given, in place of its kept copy. */
const everyProfile = ({ profile, profiles }: Known): Profile[] => [
  profile,
  ...profiles.filter(({ id }) => id !== profile.id),
];

/** What a job says, its years among it. */
const jobLines = (job: Job): string[] => [
  job.title,
  job.company,
  job.location,
  job.summary,
  ...job.highlights,
  ...yearsOf(job.start, job.end),
];

/** What a project says, its years among it. */
const projectLines = (project: Project): string[] => [
  project.name,
  project.summary,
  ...project.highlights,
  ...yearsOf(project.start, project.end),
];

/** What's true of one of the profile's jobs or projects, from every profile and the bank. */
function truthOf(part: 'job' | 'project', id: string, known: Known): Truth {
  const { profile, entries, now } = known;
  const profiles = everyProfile(known);
  if (part === 'job') {
    const job = profile.experience.find((each) => each.id === id);
    if (job === undefined) return { said: [], unconfirmed: [] };
    const jobs = profiles
      .flatMap(({ experience }) => experience)
      .filter((each) => same(each.company, job.company) && same(each.title, job.title));
    const told = entries.filter(
      ({ where }) => where?.kind === 'job' && same(where.name, job.company),
    );
    return {
      said: [...jobs.flatMap(jobLines), ...yearsRun(profile, [job], now), ...told.flatMap(toldBy)],
      unconfirmed: told.flatMap(doubted),
    };
  }
  const project = profile.projects.find((each) => each.id === id);
  if (project === undefined) return { said: [], unconfirmed: [] };
  const projects = profiles
    .flatMap(({ projects: theirs }) => theirs)
    .filter((each) => same(each.name, project.name));
  const told = entries.filter(
    ({ where }) => where?.kind === 'project' && same(where.name, project.name),
  );
  return {
    said: [...projects.flatMap(projectLines), ...told.flatMap(toldBy)],
    unconfirmed: told.flatMap(doubted),
  };
}

/** What a profile says of them besides its jobs' and projects' own lines, each part as written. */
const wideLines = (profile: Profile): string[] => [
  profile.headline,
  profile.summary,
  ...profile.education.flatMap((school) => [
    school.institution,
    school.degree,
    school.field,
    school.grade,
    ...school.highlights,
    ...yearsOf(school.start, school.end),
  ]),
  ...profile.skills.flatMap(({ name, category }) => [name, category]),
  ...profile.certifications.flatMap(({ name, issuer, date }) => [name, issuer, ...yearsOf(date)]),
  ...profile.languages.flatMap(({ name, proficiency }) => [name, proficiency]),
];

/** Everything a profile says, each part as written. */
const profileLines = (profile: Profile): string[] => [
  ...wideLines(profile),
  ...profile.experience.flatMap(jobLines),
  ...profile.projects.flatMap(projectLines),
];

/** The whole years they've worked, all their jobs together and with each skill they name. */
function yearsOfThem(known: Known): string[] {
  const { profile, now } = known;
  const profiles = everyProfile(known);
  const jobs = profiles.flatMap(({ experience }) => experience);
  const skills = profiles.flatMap(({ skills: theirs }) => theirs.map(({ name }) => name));
  return [
    ...yearsRun(profile, jobs, now),
    ...skills.flatMap((skill) => yearsRun(profile, jobs, now, skill)),
  ];
}

/**
 * What's true of them wherever they speak of one job or project: what every profile says besides
 * its jobs' and projects' own lines; where and when each job and project was, its dates in words
 * ("April 2021 to now"), so a letter can say when they joined; and the years they've worked in
 * all and with each skill (`yearsOfThem`), so "8 years of planning" holds under any job.
 */
export const truthOfThem = (known: Known): string[] => [
  ...everyProfile(known).flatMap((profile) => [
    ...wideLines(profile),
    ...profile.experience.flatMap(({ title, company, location, start, end, current }) => [
      title,
      company,
      location,
      span(start, end, current) ?? '',
    ]),
    ...profile.projects.flatMap(({ name, start, end }) => [name, span(start, end) ?? '']),
  ]),
  ...yearsOfThem(known),
];

/**
 * What's true of all of them: every profile, the bank, and the years their jobs ran, each job's,
 * all of them together, and with each skill they name.
 */
function truthOfAll(known: Known): Truth {
  const { profile, entries, now } = known;
  const profiles = everyProfile(known);
  const jobs = profiles.flatMap(({ experience }) => experience);
  return {
    said: [
      ...profiles.flatMap(profileLines),
      ...entries.flatMap(toldBy),
      ...jobs.flatMap((job) => yearsRun(profile, [job], now)),
      ...yearsOfThem(known),
    ],
    unconfirmed: entries.flatMap(doubted),
  };
}

/**
 * What a line is held to where it sits: the summary to everything known; a job's or project's line
 * to that job or project in every profile (by employer and title, or by name) and what the bank
 * tells of it, so a story's line holds only under the job or project the story happened at. Two
 * facts that disagree hold nowhere until the person settles which is right (`settledOf`).
 */
export function truthAt(place: Place, known: Known): Truth {
  const settled = { ...known, entries: settledOf(known.entries) };
  return place.part === 'summary' ? truthOfAll(settled) : truthOf(place.part, place.id, settled);
}
