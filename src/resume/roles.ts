import { COMPANY_SUFFIX, ROLE_ENDINGS, SCHOOL } from './patterns';

/** A list's parts with a company's legal suffix joined back to the part before it: "Kumo, Inc.". */
function withSuffixes(parts: readonly string[]): string[] {
  const joined: string[] = [];
  for (const part of parts) {
    if (joined.length > 0 && COMPANY_SUFFIX.test(part.trim())) {
      joined[joined.length - 1] = `${joined.at(-1) ?? ''},${part}`;
    } else {
      joined.push(part);
    }
  }
  return joined;
}

/**
 * A company and the place after its first comma ("Parcel, Portland, OR" is Parcel, in Portland,
 * OR), with a legal suffix kept in the name: "Kumo, Inc." is Kumo, Inc., and no place.
 */
function nameAndPlace(company: string): [string, string] {
  const [name = '', ...rest] = withSuffixes(company.split(','));
  return [name.trim(), rest.join(',').trim()];
}

/** Two halves, and a place after the second's first comma: "Parcel, Portland" is in Portland. */
function withPlace(first: string, second: string): [string, string, string] {
  return [first.trim(), ...nameAndPlace(second)];
}

/**
 * A heading's two halves and the place after them. It splits at " at ", a dash or a bar, or else
 * at its commas, where the halves are the first two things named and the rest is where:
 * "Senior Designer, Parcel, Portland, OR" is a title, a company and "Portland, OR".
 */
function halves(heading: string): [string, string, string] | undefined {
  const at = /^(.+?)\s+(?:at|@)\s+(.+)$/i.exec(heading);
  if (at) return withPlace(at[1] ?? '', at[2] ?? '');
  const mark = /^(.+?)\s+[—–|·-]\s+(.+)$/.exec(heading);
  if (mark) return withPlace(mark[1] ?? '', mark[2] ?? '');
  const [first, second, ...rest] = withSuffixes(heading.split(',')).map((part) => part.trim());
  if (first === undefined || second === undefined) return undefined;
  return [first, second, rest.join(', ')];
}

/** A job title: it ends with a role ("Senior Designer") or starts with one ("Head of Product"). */
const isRole = (text: string) =>
  ROLE_ENDINGS.test(text) ||
  /^(?:head|director|vp|vice president|chief|manager|lead|dean)\b.*\bof\b/i.test(text);

/**
 * A role's title, company and, when the company carries one ("Parcel, Portland"), place; and
 * whether which is the title is a guess. The heading's two halves can come on one line ("Senior
 * Designer, Parcel") or two (a subtitle), in either order; the half that reads as a job title is
 * the title.
 */
export function titleAndCompany(
  heading: string,
  subtitle = '',
): {
  title: string;
  company: string;
  location: string;
  unsure: boolean;
} {
  if (subtitle !== '') {
    const headingIsRole = isRole(heading);
    const [title, company] =
      headingIsRole && !isRole(subtitle) ? [heading, subtitle] : [subtitle, heading];
    const [name, place] = nameAndPlace(company);
    return {
      title,
      company: name,
      location: place,
      unsure: headingIsRole === isRole(subtitle),
    };
  }
  const parts = halves(heading);
  if (parts === undefined) return { title: heading, company: '', location: '', unsure: false };
  const [first, second, location] = parts;
  if (/\s(?:at|@)\s/i.test(heading)) {
    return { title: first, company: second, location, unsure: false };
  }
  const firstIsRole = isRole(first);
  const secondIsRole = isRole(second);
  if (secondIsRole && !firstIsRole) {
    return { title: second, company: first, location, unsure: false };
  }
  return { title: first, company: second, location, unsure: firstIsRole === secondIsRole };
}

const DEGREE =
  /^((?:[BM]\.?\s?(?:A|Sc|S|Eng|Ed|Phil|Arch)|MBA|BBA|Ph\.?\s?D|LLB|LLM|HND|OND)\b\.?|(?:Bachelor|Master)(?:'?s)?(?:\s+of\s+(?:Arts|Science|Engineering|Education|Business Administration|Fine Arts|Laws))?\b|Doctor(?:ate)?\s+of\s+\w+|Associate(?:'?s)?(?:\s+of\s+\w+)?|Diploma|Certificate)(?:\s+(?:in|of))?\s*(.*)$/i;

/**
 * A degree's class or score, as resumes write it after the field: "Second Class Upper", "First
 * Class Honours (4.6/5.0)", "2:1", "Distinction", "GPA 3.8/4.0", "(3.9/4.0)".
 */
/** A word a grade is written in, and nothing else: "First", "Class", "Honours", "(4.6/5.0)". */
const GRADE_WORD =
  /^(?:with|first|second|third|upper|lower|class|honou?rs|hons|distinction|merit|summa|magna|cum|laude|c?gpa:?|[\d.:/()+-]+)$/i;

const GRADE =
  /^(?:(?:first|second|third)[- ]class\b|(?:upper|lower) second\b|2:[12]\b|(?:with )?honou?rs\b|distinction\b|merit\b|(?:summa |magna )?cum laude\b|c?gpa\b|\(?\d(?:\.\d+)?\s*\/\s*\d(?:\.\d+)?\)?$)/i;

/**
 * A course's degree and field: "B.Sc. Naval Architecture" is a B.Sc. in Naval Architecture, and a course
 * with no degree's name in it ("Naval Architecture") is the field of study. A class or a score after
 * the field is its grade: "Architecture, Second Class Upper (4.06/5.0)", "Data Science
 * (3.9/4.0)". Another field after a comma stays in it: "Economics, Politics".
 */
export function degreeOf(course: string): { degree: string; field: string; grade?: string } {
  const named = DEGREE.exec(course);
  const degree = named ? (named[1] ?? '').trim() : '';
  // What follows the degree's name, less the word "degree" and a mark that set it apart:
  // "Master's, Marine Biology", "Bachelor's degree in Marine Biology".
  const rest = (named ? (named[2] ?? '') : course)
    .trim()
    .replace(/^degree\b\s*(?:(?:in|of)\b\s*)?/i, '')
    .replace(/^[,:;·|—–-]\s*/, '');
  // A grade with no field before it is the grade: "Master of Science, Distinction", "Bachelor of
  // Arts with Honours". Only when it's all grade, so an honours course keeps its field ("BSc
  // Honours Psychology").
  if (
    degree !== '' &&
    GRADE.test(rest) &&
    rest.split(/\s+/).every((word) => GRADE_WORD.test(word))
  ) {
    return { degree, field: '', grade: rest };
  }
  // A column gap sets a grade apart as a comma does: "Marine Biology⇥GPA: 3.7".
  const gap = /\t| {2,}/.exec(rest);
  if (gap && GRADE.test(rest.slice(gap.index).trim())) {
    return { degree, field: rest.slice(0, gap.index).trim(), grade: rest.slice(gap.index).trim() };
  }
  for (const comma of rest.matchAll(/,/g)) {
    const after = rest.slice(comma.index + 1).trim();
    if (GRADE.test(after))
      return { degree, field: rest.slice(0, comma.index).trim(), grade: after };
  }
  const score = /\s*\((\d(?:\.\d+)?\s*\/\s*\d(?:\.\d+)?)\)$/.exec(rest);
  if (score) return { degree, field: rest.slice(0, score.index).trim(), grade: score[1] ?? '' };
  return { degree, field: rest };
}

/**
 * A degree's name, field and school, and whether their order is a guess. The heading's two halves
 * can come on one line or two (a subtitle), in either order; the half naming a school is the school.
 * A course with no degree's name in it ("Naval Architecture") is the field of study.
 */
export function degreeAndSchool(
  heading: string,
  subtitle = '',
): {
  degree: string;
  field: string;
  institution: string;
  unsure: boolean;
  grade?: string;
} {
  // A class or a score among a one-line heading's parts is its grade, wherever it sits ("B.Sc.
  // Naval Architecture, First Class, University of Lagos"); the rest is read as before.
  const [lead = '', ...others] = subtitle === '' ? heading.split(/\s*,\s*/) : [heading];
  // A part with another mark in it holds more than a grade: "First Class · Example University".
  const isGrade = (part: string) => GRADE.test(part) && !/\s[·|—–-]\s/.test(part);
  const graded = others.filter(isGrade);
  const line = [lead, ...others.filter((part) => !isGrade(part))].join(', ');
  // A degree has no place of its own: one written after the school stays with the school's name.
  const [first, second, place] =
    subtitle === ''
      ? (halves(line) ?? [line, '', ''])
      : SCHOOL.test(subtitle) && !SCHOOL.test(heading)
        ? [heading, subtitle, '']
        : [subtitle, heading, ''];
  if (second === '' && SCHOOL.test(first)) {
    return {
      degree: '',
      field: '',
      institution: first,
      unsure: false,
      ...(graded.length === 0 ? {} : { grade: graded.join(', ') }),
    };
  }
  const schoolFirst = SCHOOL.test(first) && !SCHOOL.test(second);
  const [course, school] = schoolFirst ? [second, first] : [first, second];
  const institution = place === '' ? school : `${school}, ${place}`;
  const { degree, field, grade } = degreeOf(course);
  const unsure =
    second !== '' && !SCHOOL.test(first) && !SCHOOL.test(second) && DEGREE.exec(course) === null;
  const grades = [...graded, ...(grade === undefined ? [] : [grade])];
  return {
    degree,
    field,
    institution,
    unsure,
    ...(grades.length ? { grade: grades.join(', ') } : {}),
  };
}
