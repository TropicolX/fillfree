import type { Trial } from '../ai/connections';
import { buildMessages } from '../ai/prompt';
import { joined, span } from '../jobs/fit/profile-text';
import type { Profile } from '../profiles/profile';
import { isToldInAnother } from '../questions/language';
import { isBulleted, wordsIn } from '../questions/rules';
import { madeGeneral } from './figures';
import { newestFirst } from './from-resume';
import { madeUpIn } from './made-up';
import { namedOn, peopleIn, saidByRole } from './people';
import { plain } from './tapped/fit';

/*
 * What an AI writes first, as it's connected (SPEC 2.3, 4.1): a question any employer asks,
 * answered from the person's own resume, in the same small request that finds out whether it
 * answers at all. It's only to be read: nothing keeps it, and no form gets it.
 */

/** The question on setup's desk, which the AI answers. */
export const FIRST_QUESTION = 'Tell us a little about yourself.';

const SYSTEM = [
  'You are the person whose resume is given. Answer the question from it, as you’d say it to someone you’ve just met.',
  'Write one or two short sentences, at most 30 words in all: what you do and where, then one real thing you’ve worked on. Use plain everyday words and contractions, in the first person.',
  'Say only what the resume says. Add no feeling, no praise of yourself and no result or number it doesn’t give, and never say you led, built or designed what it doesn’t say you did.',
  'Answer in English, with the sentences alone.',
].join(' ');

/** The fewest words that answer it, and the most that fit the sheet. */
const FEWEST = 6;
const MOST = 45;
/** The jobs, or the projects where there are none, that say who somebody is. */
const MOST_PLACES = 2;
const MOST_LINES = 3;
const MOST_SKILLS = 12;

/** The newest of what they've done, a few lines of each, their newest school and their skills. */
function briefOf({ headline, experience, projects, education, skills }: Profile): string {
  const places = [
    ...newestFirst(experience).map((job) => ({
      heading: [job.title, job.company, span(job.start, job.end, job.current)],
      lines: [...job.highlights, job.summary],
    })),
    ...newestFirst(projects).map((project) => ({
      heading: [project.name, span(project.start, project.end)],
      lines: [...project.highlights, project.summary],
    })),
  ].slice(0, MOST_PLACES);
  const [school] = newestFirst(education);
  return [
    headline,
    ...places.flatMap(({ heading, lines }) => [
      joined(heading, ', '),
      ...lines
        .filter((line) => line.trim() !== '')
        .slice(0, MOST_LINES)
        .map((line) => `- ${line}`),
    ]),
    school === undefined
      ? ''
      : joined(
          [school.degree, school.field, school.institution, span(school.start, school.end)],
          ', ',
        ),
    skills.length === 0
      ? ''
      : `Skills: ${skills
          .slice(0, MOST_SKILLS)
          .map(({ name }) => name)
          .join(', ')}`,
  ]
    .filter((line) => line.trim() !== '')
    .join('\n');
}

/** What only an AI says of itself. */
const AS_AN_AI = /\bas an? (?:AI|language model)\b|\blanguage model\b|\bthe resume\b/i;

/**
 * The answer as it's shown, or nothing where it can't be: a word the resume doesn't bear out, a
 * list, a line cut short, or more than the sheet holds. It's the person's first look at what their
 * AI writes, so one that's wrong is worse than none.
 */
function shown(answer: string, told: string): string | undefined {
  const words = plain(answer)
    .replace(/\s*[—–]\s*(?=\p{L})/gu, ', ')
    .replace(/\s*\n\s*/g, ' ');
  const count = wordsIn(words).length;
  const isWhole = count >= FEWEST && count <= MOST && /[.!?]$/.test(words) && !isBulleted(answer);
  if (!isWhole || /[[\]]/.test(words) || AS_AN_AI.test(words)) return undefined;
  const madeUp = madeUpIn(words, { told, isEnglish: !isToldInAnother(told, 'en') });
  return madeUp.length === 0 ? words : undefined;
}

/**
 * The first request for a newly connected AI, from the profile their resume filled. Nothing where
 * there's no profile, or nothing on it says what they do: then it's only asked whether it answers.
 */
export function firstLine(profile: Profile | undefined): Trial | undefined {
  if (profile === undefined) return undefined;
  const { experience, projects, education } = profile;
  if (experience.length + projects.length + education.length === 0) return undefined;
  const whole = briefOf(profile);
  const known = namedOn(profile);
  // Other people are said by who they are, and sums by their size, as in all an AI is sent.
  const told = saidByRole(madeGeneral(whole), peopleIn([whole], known), known);
  return {
    messages: buildMessages({
      system: SYSTEM,
      task: FIRST_QUESTION,
      pages: [{ source: 'their resume', text: told }],
    }),
    keep: (answer) => shown(answer, told),
  };
}
