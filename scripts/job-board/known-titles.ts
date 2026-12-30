import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { plain } from '../../src/engine/fit';
import { goesBy } from '../../src/job-board/none-open';
import type { EmployerJobs } from '../../src/job-board/job';
import { saysNoJob } from './crawl-pages';
import { writeWhole } from './kept-files';

/*
 * What a job's title is like, by the titles of the jobs a collection has, in whatever languages they
 * are. It tells a job's page from the others on an employer's own site, where nothing on it does.
 */

/** Where the part of a title that says what the job is ends: "Night Pilot" of "Night Pilot (Ystad)". */
const ENDS = /,|\s[-–—|:•·/]\s|[([|]|:\s/u;
/** That part's words, as they're compared. */
export const mainOf = (title: string): string => plain(title.split(ENDS)[0] ?? '');

/**
 * The words that pages about jobs are headed with, in the languages boards were seen to have them in:
 * "Join our team", "Now hiring", "Wir stellen ein". Some postings are called that too. A title has at
 * least one other word.
 */
const SAY_NONE = new Set(
  [
    'a about and application apply are asap at career careers contact current description employment',
    'for future general here hiring immediate immediately in job jobs join new now of offer offers',
    'online open opening openings opportunities opportunity our position positions posting recruiting',
    'recruitment role roles search team the title to today urgent urgently us vacancies vacancy we',
    'with work working you your',
    'bewerben bewerbung ein initiativ initiative initiativbewerbung jetzt karriere offene stelle',
    'stellen stellenangebot stellenangebote suchen unser unserem unsere wir',
    'vacature vacatures werken bij ons candidature candidatures d de emploi emplois offre offres',
    'recrutement spontanee con empleo empleos nosotros trabaja trabajo lavora noi conosco trabalhe',
    'vaga vagas',
  ].flatMap((words) => words.split(' ')),
);
/** Whether a title's main words say no more than that there's a job, or which one of some: "job 2". */
const saysNone = (main: string): boolean =>
  main.split(' ').every((word) => SAY_NONE.has(word) || /^\d+$/.test(word));

/** How many employers have to have a title. One of a single word can be a team's or a page's name. */
const ENOUGH = 2;
const ENOUGH_ALONE = 10;
/** How many of those titles a word has to start or end, and how much of all that have it. */
const ENOUGH_OF_ROLE = 10;
const MOST_OF_ROLE = 0.7;

export interface Titles {
  /** Those that some employers have, by their main words: "night pilot". */
  titles: ReadonlySet<string>;
  /** The words that say who does the job, as many titles start or end with them: "pilot". */
  roles: ReadonlySet<string>;
}

/** The titles that at least so many employers have, by the words in them. */
function shared(employers: readonly EmployerJobs[]): string[] {
  const whose = new Map<string, Set<string>>();
  for (const { employer, jobs } of employers) {
    const company = goesBy(employer.company);
    for (const main of new Set(jobs.map(({ title }) => mainOf(title)))) {
      const theirs = whose.get(main);
      if (theirs === undefined) whose.set(main, new Set([company]));
      else if (theirs.size < ENOUGH_ALONE) theirs.add(company);
    }
  }
  whose.delete('');
  return [...whose].flatMap(([main, { size }]) =>
    size >= (main.includes(' ') ? ENOUGH : ENOUGH_ALONE) && !saysNone(main) ? [main] : [],
  );
}

/** How many times each of some words is among them. */
function timesOf(words: readonly string[]): Map<string, number> {
  const times = new Map<string, number>();
  for (const word of words) times.set(word, (times.get(word) ?? 0) + 1);
  return times;
}

/** What some employers' jobs teach of what a title is like. */
export function titlesOf(employers: readonly EmployerJobs[]): Titles {
  const titles = new Set(shared(employers));
  const inWords = [...titles].map((title) => title.split(' '));
  const all = timesOf(inWords.flat());
  /** The words that are mostly in the one place of a title, of all that they're in. */
  const mostlyAt = (place: 0 | -1): string[] =>
    [...timesOf(inWords.map((words) => words.at(place) ?? ''))].flatMap(([word, times]) =>
      times >= ENOUGH_OF_ROLE &&
      times >= MOST_OF_ROLE * (all.get(word) ?? 0) &&
      /^\p{L}+$/u.test(word)
        ? [word]
        : [],
    );
  // Many say what kind of job it is at their start, "global": there, only one that's a title itself.
  const roles = [...mostlyAt(-1), ...mostlyAt(0).filter((word) => titles.has(word))];
  // "Job" and "opportunity" end many, and are on pages that name none.
  return {
    titles,
    roles: new Set(roles.filter((word) => !saysNoJob(word) && !saysNone(word))),
  };
}

/** Letters that can say a job is for a man or a woman, or anyone: "(m/w/d)", "h/f", "k/m". */
export const FOR_ANYONE = String.raw`(?<![\p{L}\d/|])[dfhkmvwx](?:\s?[/|]\s?[dfhkmnvwx]){1,3}(?![\p{L}\d/|])`;
const LETTERS = new RegExp(FOR_ANYONE, 'gu');
/** Whether some words say that, which nothing but a job's title does. */
function isForAnyone(words: string): boolean {
  // A title can have others before them, such as its languages: "D/F (m/w/d)".
  return [...words.toLowerCase().matchAll(LETTERS)].some(
    ([letters]) => letters.includes('m') || (letters.includes('h') && letters.includes('f')),
  );
}

/**
 * Whether some words are like a job's title: one that's known, one with a word for who does it, or
 * one that says it's for anyone.
 */
export function isLikeTitle({ titles, roles }: Titles, words: string): boolean {
  const main = mainOf(words);
  return titles.has(main) || main.split(' ').some((word) => roles.has(word)) || isForAnyone(words);
}

const Kept = z.object({ titles: z.array(z.string()), roles: z.array(z.string()) });
const at = (folder: string) => join(folder, 'titles.json');

/** Those a folder keeps from its last files, or nothing where there are none yet. */
export function readTitles(folder: string): Titles | undefined {
  if (!existsSync(at(folder))) return undefined;
  const { titles, roles } = Kept.parse(JSON.parse(readFileSync(at(folder), 'utf8')));
  return { titles: new Set(titles), roles: new Set(roles) };
}

export function writeTitles(folder: string, { titles, roles }: Titles): void {
  writeWhole(at(folder), { titles: [...titles], roles: [...roles] });
}
