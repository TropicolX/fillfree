import { yearsWith } from '../../engine/years';
import type { Profile } from '../../profiles/profile';

/*
 * A profile as their AI reads it for a closer read of a job's fit: the work, schooling, skills
 * and languages, with no contact details, which a read has no use for. Dates are in words, so a
 * sentence that names a month names one the profile has; and their years of work are counted
 * here, as the fit counts them, so their AI never does the sum.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A profile's date in words: "2007-08" is "August 2007", "2007" stays. */
function inWords(date: string | null): string | undefined {
  if (date === null) return undefined;
  const [year, month] = date.split('-');
  const named = month === undefined ? undefined : MONTHS[Number(month) - 1];
  return named === undefined ? year : `${named} ${String(year)}`;
}

/** When something ran, in words: "March 2019 to now", "2015 to 2018"; nothing where neither's known. */
export function span(
  start: string | null,
  end: string | null,
  current = false,
): string | undefined {
  const from = inWords(start);
  const to = current ? 'now' : inWords(end);
  if (from === undefined && to === undefined) return undefined;
  return [from, to].filter((date) => date !== undefined).join(' to ');
}

/** A line of parts that are there, apart from those that aren't: "Fleet Planner, Harbour Ferries". */
export const joined = (parts: readonly (string | undefined)[], by: string): string =>
  parts.filter((part): part is string => part !== undefined && part.trim() !== '').join(by);

/** The profile as text, a line each, where `now` is when its years of work are counted to. */
export function profileText(profile: Profile, now: Date): string {
  const years = yearsWith(profile, { of: 'all-work' }, now);
  const skills = profile.skills.map(({ name }) => name);
  const languages = profile.languages.map(({ name, proficiency }) =>
    proficiency === '' ? name : `${name} (${proficiency})`,
  );
  return [
    profile.headline,
    profile.summary,
    years === undefined ? '' : `Years of work, from the roles' dates: ${String(years)}`,
    ...profile.experience.flatMap((job) => [
      joined([joined([job.title, job.company], ', '), job.location], ', '),
      span(job.start, job.end, job.current) ?? '',
      job.summary,
      ...job.highlights.map((line) => `- ${line}`),
    ]),
    ...profile.education.flatMap((school) => [
      joined([joined([school.degree, school.field], ', '), school.institution], ', '),
      joined([span(school.start, school.end), school.grade], ', '),
      ...school.highlights.map((line) => `- ${line}`),
    ]),
    skills.length === 0 ? '' : `Skills: ${skills.join(', ')}`,
    ...profile.projects.flatMap((project) => [
      joined([project.name, span(project.start, project.end)], ', '),
      project.summary,
      ...project.highlights.map((line) => `- ${line}`),
    ]),
    ...profile.certifications.map(({ name, issuer }) => joined([name, issuer], ', ')),
    languages.length === 0 ? '' : `Languages: ${languages.join(', ')}`,
  ]
    .filter((line) => line.trim() !== '')
    .join('\n');
}
