import { keyOf, type Term, wordsOf } from '../jobs/fit/asks';
import type { Profile } from '../profiles/profile';
import type { Flag } from './traced';

/*
 * The changes tailoring makes to a resume for one job (SPEC 4.5), each for the person to take
 * or leave, and the resume they make. The profile itself never changes: `tailored` gives a copy.
 */

/** One of the profile's jobs or projects. */
export interface Item {
  part: 'job' | 'project';
  id: string;
}

/** A line a change says in other words: the summary, or a job's or project's summary or line. */
export type LineAt = { part: 'summary' } | (Item & { line: number | 'summary' });

/** What code can order: the skills, or a job's or project's lines. */
export type Listed = { part: 'skills' } | Item;

/** One change, for the person to take or leave. */
export type Change =
  /**
   * The skills, or a job's or project's lines, those holding most of the posting's terms (`by`)
   * first, with the ones its lines hold, as the posting writes them (`leads`).
   */
  | { kind: 'order'; of: Listed; by: readonly Term[]; leads: string[] }
  /** A line in other words, answering a passage of the posting, with what the check found. */
  | { kind: 'rewrite'; at: LineAt; words: string; answers: string; flags: Flag[] }
  /**
   * A new line from a story in the bank, under the job or project it happened at, placed among
   * its lines by the posting's terms (`by`).
   */
  | {
      kind: 'story';
      entry: string;
      under: Item;
      words: string;
      answers: string;
      flags: Flag[];
      by: readonly Term[];
    };

/** How much some words hold of the terms: the weight of each one they say. */
export function weightIn(words: string, terms: readonly Term[]): number {
  const key = ` ${keyOf(wordsOf(words))} `;
  return terms.reduce((sum, term) => (key.includes(` ${term.key} `) ? sum + term.weight : sum), 0);
}

/** Things, those holding most of the terms first, otherwise as they were. */
export const ordered = <T>(
  things: readonly T[],
  words: (thing: T) => string,
  by: readonly Term[],
) =>
  things
    .map((thing) => ({ thing, weight: weightIn(words(thing), by) }))
    // Sorting keeps the order of things that weigh the same.
    .sort((a, b) => b.weight - a.weight)
    .map(({ thing }) => thing);

/** What a job or a project says for itself, which changes can change. */
interface Lines {
  summary: string;
  highlights: string[];
}

/** Whether an order moves any of some lines. */
const moves = (lines: readonly string[], by: readonly Term[]) =>
  ordered(lines, (line) => line, by).some((line, at) => line !== lines[at]);

/**
 * Whether a change starts in use: an order, and a line in other words that nothing in it was
 * flagged; a flagged line and a line from a story wait for the person to choose them.
 */
export const startsOn = (change: Change): boolean =>
  change.kind === 'order' || (change.kind === 'rewrite' && change.flags.length === 0);

/**
 * Code's own order for a job (SPEC 2.3, nothing asked of an AI): the skills, and each job's and
 * project's lines, where the posting's terms would move any, each with the terms it leads with.
 */
export function orderFor(profile: Profile, terms: readonly Term[]): Change[] {
  const lists: [Listed, string[]][] = [
    [{ part: 'skills' }, profile.skills.map(({ name }) => name)],
    ...profile.experience.map(({ id, highlights }): [Listed, string[]] => [
      { part: 'job', id },
      highlights,
    ]),
    ...profile.projects.map(({ id, highlights }): [Listed, string[]] => [
      { part: 'project', id },
      highlights,
    ]),
  ];
  return lists
    .filter(([, lines]) => moves(lines, terms))
    .map(([of, lines]) => ({
      kind: 'order',
      of,
      by: [...terms],
      leads: terms
        .filter((term) => lines.some((line) => weightIn(line, [term]) > 0))
        .map(({ shown }) => shown),
    }));
}

/**
 * The resume the chosen changes make of a profile: lines in other words first, by where they
 * were; then the stories' lines, each among the lines of the job or project it goes under by
 * the posting's terms; then each order, over the lines as they now are. Everything else stays
 * as it is.
 */
export function tailored(profile: Profile, chosen: readonly Change[]): Profile {
  let { summary, experience, projects, skills } = profile;
  const on = (item: Item, change: (lines: Lines) => Partial<Lines>) => {
    if (item.part === 'job') {
      experience = experience.map((job) => (job.id === item.id ? { ...job, ...change(job) } : job));
    } else {
      projects = projects.map((project) =>
        project.id === item.id ? { ...project, ...change(project) } : project,
      );
    }
  };
  for (const change of chosen) {
    if (change.kind !== 'rewrite') continue;
    const { at, words } = change;
    if (at.part === 'summary') summary = words;
    else if (at.line === 'summary') on(at, () => ({ summary: words }));
    else {
      const line = at.line;
      on(at, ({ highlights }) => ({
        highlights: highlights.map((was, index) => (index === line ? words : was)),
      }));
    }
  }
  for (const change of chosen) {
    if (change.kind !== 'story') continue;
    const { under, words, by } = change;
    // After the last line holding as much of the posting as it, so a story's line that answers
    // the posting rises without an order being chosen, and one that doesn't goes last.
    const weight = weightIn(words, by);
    on(under, ({ highlights }) => {
      const at = highlights.findLastIndex((line) => weightIn(line, by) >= weight) + 1;
      return { highlights: highlights.toSpliced(at, 0, words) };
    });
  }
  for (const change of chosen) {
    if (change.kind !== 'order') continue;
    const { of, by } = change;
    if (of.part === 'skills') skills = ordered(skills, ({ name }) => name, by);
    else on(of, ({ highlights }) => ({ highlights: ordered(highlights, (line) => line, by) }));
  }
  return { ...profile, summary, experience, projects, skills };
}
