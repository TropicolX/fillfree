import { BankEntry, type Where } from '../bank/entry';
import type { Profile } from '../profiles/profile';
import { sharedWords } from '../questions/best-fit';
import type { QuestionKind } from '../questions/kind-names';
import type { Told } from './write';

/*
 * A draft from the resume for now (DESIGN 6, "Other ways to answer"): the one line of the resume
 * that best answers the question, written as an answer is written from one entry, so the check
 * holds the draft to that line as it holds one to an entry's words.
 */

/**
 * The kinds of question a resume speaks to: what they did, how they work and how well they know
 * a skill. Why this job, an opinion and something about them aren't on a resume, so a draft of
 * those from it would have to make them up (SPEC 2.4).
 */
export const FROM_RESUME_KINDS: readonly QuestionKind[] = [
  'a-time-when',
  'how-you-work',
  'skill-check',
];

/** The start of the ID of an entry made from a resume line, which no entry in the bank has. */
const RESUME = 'resume:';

/**
 * Whether an entry is a line of the resume. Their AI is always asked whether it answers the
 * question: code picks it by the words it shares, which can't tell.
 */
export const isFromResume = ({ id }: Pick<Told, 'id'>): boolean => id.startsWith(RESUME);

/** The most a label holds, as the bank's entries have it. */
const LABEL = 120;

/** A line of the resume, with where it's from and when. */
interface Line {
  words: string;
  where: Where;
  /** What the card says it's from: "Deck officer at Harbour Ferries". */
  name: string;
  when: Told['when'];
  /** Whether it's a role they hold now: a line with no end may only not say. */
  now: boolean;
}

interface Dated {
  start: string | null;
  end: string | null;
  current?: boolean;
}

/** When a part of the resume ended, for the newest first: a role held now, else its end or start. */
const endOf = ({ start, end, current = false }: Dated): string =>
  current ? '9999' : (end ?? start ?? '');

export const newestFirst = <T extends Dated>(items: readonly T[]): T[] =>
  [...items].sort((one, other) => endOf(other).localeCompare(endOf(one)));

const whenOf = ({ start, end, current = false }: Dated): Told['when'] =>
  start === null && end === null ? null : { start, end: current ? null : end };

/** Each line of the resume: its jobs' first, then its projects' and its schools', newest first. */
function linesOf(profile: Profile): Line[] {
  return [
    ...newestFirst(profile.experience).flatMap((job) =>
      job.highlights.map((words) => ({
        words,
        where: { kind: 'job' as const, name: job.company },
        name: job.title === '' ? job.company : `${job.title} at ${job.company}`,
        when: whenOf(job),
        now: job.current,
      })),
    ),
    ...newestFirst(profile.projects).flatMap((project) =>
      project.highlights.map((words) => ({
        words,
        where: { kind: 'project' as const, name: project.name },
        name: project.name,
        when: whenOf(project),
        now: false,
      })),
    ),
    ...newestFirst(profile.education).flatMap((school) =>
      school.highlights.map((words) => ({
        words,
        where: { kind: 'school' as const, name: school.institution },
        name:
          school.degree === '' ? school.institution : `${school.degree} at ${school.institution}`,
        when: whenOf(school),
        now: false,
      })),
    ),
  ].filter(({ where }) => where.name !== '');
}

/**
 * The lines of the resume whose own words `keep` says to, each with where it's from, and when it
 * was over, for an answer from more than one (`fromTaps`): "Deck officer at Harbour Ferries, now:
 * Rebuilt the crew rota."
 */
export const datedLines = (profile: Profile, keep: (words: string) => boolean): string[] =>
  linesOf(profile)
    .filter(({ words }) => keep(words))
    .map(({ words, name, when, now }) => {
      const end = when?.end ?? undefined;
      const until = now ? ', now' : end === undefined ? '' : `, until ${end}`;
      return `${name}${until}: ${words}`;
    });

/**
 * The line of the resume a question's draft is written from, as an entry: the one that shares
 * most of the question's words, the newest first among those as close. None where no line shares
 * a word that says what the question asks about, or there's no resume: a draft from a line with
 * nothing of the question in it would only be one more request their AI turns down. A story for
 * "a time when", a note on how they work for the other kinds.
 */
export function fromResume(
  question: string,
  kind: QuestionKind,
  profile: Profile | undefined,
): Told | undefined {
  if (profile === undefined || !FROM_RESUME_KINDS.includes(kind)) return undefined;
  const lines = linesOf(profile);
  const shared = lines.map((line) => sharedWords(question, line.words));
  const most = Math.max(0, ...shared);
  const at = shared.indexOf(most);
  const line = lines[at];
  if (most === 0 || line === undefined) return undefined;
  const entry = BankEntry.parse({
    id: `${RESUME}${String(at)}`,
    createdAt: 0,
    updatedAt: 0,
    profileId: profile.id,
    shelf: kind === 'a-time-when' ? 'stories' : 'how-i-work',
    label: line.name.slice(0, LABEL).trimEnd(),
    words: line.words,
    where: line.where,
    when: line.when,
  });
  return entry.shelf === 'answers' ? undefined : entry;
}
