import { degreeLevel, type DegreeLevel } from '../../engine/degrees';
import { yearsWith } from '../../engine/years';
import type { Profile } from '../../profiles/profile';
import { keyOf, titlesIn, titleWords, wordsOf } from './asks';
import { languageOf } from './language';
import { languagesSpoken } from './spoken';
import { kindsOf, likenessOfEach, type TheirTitles } from './titles';
import { manyWords } from '../many-words';
import { languageNamed } from './words';

/*
 * A profile as jobs are measured against it, worked out once for many: its words, its titles, and
 * the years, degrees and languages it has. The fit of one posting (`fit.ts`) and the scores of a
 * table of jobs (`score.ts`) are both worked out from this, so they can't come to differ.
 */

/** What a fit is measured against: the profile in use, what they want next, and today. */
export interface FitAgainst {
  profile: Profile;
  /** Their answer to what they want next, where they gave one. */
  wants?: string;
  now: Date;
}

/** Something of theirs that can have a job's title: a role, their headline, what they want next. */
export interface TheirTitle {
  title: string;
  from: 'role' | 'headline' | 'wants';
}

export interface Against {
  /** Its words, as terms are compared, as every run of them that a term's key could be. */
  phrases: ReadonlySet<string>;
  /** The same one at a time, as the index of words has them. */
  words: ReadonlySet<string>;
  titles: readonly TheirTitle[];
  /** What jobs' titles are compared with. */
  compared: TheirTitles;
  /**
   * How alike a job's title is to each of those, 0 to 1, and how many of its words each has, by its
   * main words.
   */
  titleIn: (words: readonly string[]) => { like: number; has: number }[];
  /** The years their roles add up to, where their dates say. */
  years: number | undefined;
  hasDegree: (asked: DegreeLevel) => boolean;
  speaks: (language: string) => boolean;
}

const DEGREES: readonly DegreeLevel[] = ['associate', 'bachelor', 'master', 'doctorate'];

/** The most words a term's key has: three a phrase, hyphens apart. */
const LONGEST_KEY = 6;

function phrasesIn(texts: readonly string[]): Set<string> {
  const found = new Set<string>();
  for (const text of texts) {
    const words = keyOf(wordsOf(text)).split(' ');
    for (let at = 0; at < words.length; at += 1) {
      for (let length = 1; length <= LONGEST_KEY && at + length <= words.length; length += 1) {
        found.add(words.slice(at, at + length).join(' '));
      }
    }
  }
  return found;
}

/** Whether a profile says anything a fit can be measured on: a role, a skill, a summary. */
const hasSubstance = ({ experience, skills, summary, headline }: Profile): boolean =>
  experience.length > 0 || skills.length > 0 || summary !== '' || headline !== '';

/** Everything a profile says in words of its own. */
const textsOf = (profile: Profile): string[] => [
  profile.headline,
  profile.summary,
  ...profile.experience.flatMap((role) => [role.title, role.summary, ...role.highlights]),
  ...profile.skills.map((skill) => skill.name),
  ...profile.projects.flatMap((project) => [project.name, project.summary, ...project.highlights]),
  ...profile.certifications.map((certification) => certification.name),
  ...profile.education.flatMap((school) => [school.degree, school.field, ...school.highlights]),
];

/** The languages someone could work in, by their profile: listed there, or written in it. */
export const languagesOf = (profile: Profile): ReadonlySet<string> =>
  languagesSpoken(profile, languageOf(textsOf(profile).join('\n')));

/** A profile as jobs are measured against it: nothing for one with nothing to measure. */
export function againstOf({ profile, wants, now }: FitAgainst): Against | undefined {
  if (!hasSubstance(profile)) return undefined;
  const titles = [
    ...profile.experience.map((role) => ({ title: role.title, from: 'role' as const })),
    { title: profile.headline, from: 'headline' as const },
    { title: wants ?? '', from: 'wants' as const },
  ];
  // A headline or what they want next can say several, one after another.
  const partsOf = titles.map(({ title, from }) =>
    from === 'role'
      ? { roles: [titleWords(title)], said: [] }
      : { roles: [], said: titlesIn(title) },
  );
  const roles = partsOf.flatMap((parts) => parts.roles);
  const said = partsOf.flatMap((parts) => parts.said);
  const kinds = kindsOf([...roles, ...said]);
  // One that's all marks, as a resume's stray "•" is, has no words to be found by.
  const skills = new Set(
    profile.skills.map(({ name }) => keyOf(wordsOf(name))).filter((key) => key !== ''),
  );
  const degrees = profile.education
    .map((school) => degreeLevel(school.degree))
    .filter((level) => level !== undefined)
    .map((level) => DEGREES.indexOf(level));
  const languages = languagesOf(profile);
  const phrases = phrasesIn(textsOf(profile));
  return {
    phrases,
    words: new Set([...phrases].filter((phrase) => !phrase.includes(' '))),
    titles,
    compared: { roles, said, kinds, skills },
    titleIn: (asked) => {
      const one = manyWords([asked], (words) => words);
      return partsOf.map((parts) => ({
        like: likenessOfEach(one, { ...parts, kinds, skills })[0] ?? 0,
        has: asked.filter((word) =>
          [...parts.roles, ...parts.said].some((its) => its.includes(word)),
        ).length,
      }));
    },
    years: yearsWith(profile, { of: 'all-work' }, now),
    hasDegree: (asked) => degrees.some((level) => level >= DEGREES.indexOf(asked)),
    speaks: (language) => languages.has(languageNamed(language)),
  };
}
