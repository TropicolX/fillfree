import type { BankEntry, StoryFields, Where } from '../../bank/entry';
import { labelOf } from '../../bank/label';
import type { Profile } from '../../profiles/profile';
import { heardFacts } from './told';

/*
 * "Dig behind the bullets" (SPEC 4.14's stocking up): the resume's lines, one at a time, each
 * asking "what's the story behind this?". A story told behind a line is named by the line, so the
 * line isn't asked again once a story of it is kept.
 */

/** A line of the resume to dig behind, with where it happened and what it was there. */
export interface ResumeLine {
  text: string;
  where: Where;
  /** What they were there, as shown under the line: "Deck officer, Harbour Ferries". */
  under: string;
}

/** The latest first, as the resume reads: what they're in now, then by when each ended. */
const latestFirst = <T extends { current?: boolean; start: string | null; end: string | null }>(
  items: readonly T[],
): T[] =>
  [...items].sort((a, b) => {
    const end = (item: T) => (item.current === true ? '9999' : (item.end ?? item.start ?? ''));
    return end(b).localeCompare(end(a));
  });

/** Some parts joined as a line says them, the empty ones left out. */
const joined = (...parts: string[]): string =>
  parts
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(', ');

/**
 * The resume's lines to dig behind, in its order: each job's, the latest first, then each
 * project's and each school's. None that a story kept is already behind (named by the line), and
 * each once.
 */
export function linesOf(
  profile: Profile | undefined,
  kept: readonly Pick<BankEntry, 'shelf' | 'label'>[],
): ResumeLine[] {
  if (profile === undefined) return [];
  const behind = new Set(
    kept.filter(({ shelf }) => shelf === 'stories').map(({ label }) => label.toLowerCase()),
  );
  const jobs = latestFirst(profile.experience).flatMap((job) =>
    job.highlights.map((text) => ({
      text,
      where: { kind: 'job' as const, name: job.company.trim() || job.title.trim() },
      under: joined(job.title, job.company),
    })),
  );
  const projects = latestFirst(profile.projects).flatMap((project) =>
    project.highlights.map((text) => ({
      text,
      where: { kind: 'project' as const, name: project.name },
      under: project.name,
    })),
  );
  const schools = latestFirst(profile.education).flatMap((school) =>
    school.highlights.map((text) => ({
      text,
      where: { kind: 'school' as const, name: school.institution.trim() || school.degree.trim() },
      under: joined(school.degree, school.institution),
    })),
  );
  const seen = new Set<string>();
  return [...jobs, ...projects, ...schools].filter(({ text, where }) => {
    const key = labelOf(text).toLowerCase();
    // A place with no name can't be kept as where it was.
    if (where.name === '' || behind.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The story told behind a line, as the bank keeps it: named by the line, so it's known as told;
 * their words; where it happened; and the facts they kept on the check, each confirmed. It answers
 * a "time when", as the story card's stories do.
 */
export function storyBehind(
  line: ResumeLine,
  words: string,
  facts: readonly string[],
): StoryFields {
  return {
    label: labelOf(line.text),
    words: words.trim(),
    where: line.where,
    taps: [],
    facts: heardFacts(facts),
    questionKinds: ['a-time-when'],
  };
}
