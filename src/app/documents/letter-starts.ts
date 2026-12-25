import type { BankEntry } from '../../bank/entry';
import { asksOf, wordsOf } from '../../jobs/fit/asks';
import { runsOf, type Run } from '../../jobs/fit/marks';
import { confirmedOf, storiesFor, type LetterOf } from '../../letters/request';
import type { Profile } from '../../profiles/profile';
import { sharedWords } from '../../questions/best-fit';
import { postingText } from '../../research/ai-hooks';
import { didIn } from '../../writing/did';
import { keptIn, namedOn, peopleIn, saidByRole } from '../../writing/people';
import { LIST_MARKER, sentencesOf } from '../../writing/tell-tales';
import { wantsOf } from '../panel/tap-facts';
import { nameOf } from '../stories/story-rows';

/*
 * The lines a letter with no words can start with (DESIGN 7, "A first line to begin from"), made
 * in code from what they've told fillfree, with no AI: their latest job beside the one they're
 * writing to; something they did that the posting asks about; and what they said they want next.
 * Each is true as it stands (SPEC 2.4), and a way to say it that code can't be sure of is no line.
 */

/** What a line is from, as it's named under it. */
export type StartFrom =
  | { of: 'job' | 'project' | 'story'; name: string }
  /** What they want next, or what drew them to this job. */
  | { of: 'wants' | 'why' };

/** A line to start a letter with: its words, what they're from, and what in them the job asks. */
export interface Start {
  readonly words: string;
  readonly from: StartFrom;
  /** In the line's order, none over another. */
  readonly marks: readonly Run[];
}

/** The most lines offered. */
export const MOST_STARTS = 3;
/** The longest a line is: about three of the letter's own lines. */
const LONGEST = 200;
/** The longest a job's title is said whole; one longer is "this role". */
const LONGEST_TITLE = 60;
/** The fewest words of theirs that say something. */
const FEWEST_WORDS = 4;

type Role = Profile['experience'][number];

/**
 * A title as it's said in a sentence: without what's in brackets, or after a dash or a comma
 * ("Product Designer, Growth (Remote)"), unless that leaves one word ("VP, Marketing").
 */
export function titleSaid(title: string): string {
  const whole = title
    .replace(/\([^)]*\)|\[[^\]]*\]/gu, ' ')
    .split(/\s[-–—|/@]\s/u)[0]
    ?.replace(/\s+/gu, ' ')
    .trim();
  const [first = ''] = (whole ?? '').split(/\s*[,:;]\s*/u);
  return first.includes(' ') ? first : (whole ?? '');
}

/** Titles one person holds at a place, said without "a": "I’ve been Head of Design at Parcel". */
const ONE_OF =
  /^(?:head|chief|vice president|vp|svp|evp|president|chair|(?:co-?)?founder|owner|managing director|C[A-Z]O)\b/iu;
/** Words that start with a vowel's letter and a consonant's sound: "a UX designer", "a user…". */
const YOU_SOUND = /^(?:u[bcfhjkqrst][aeiou]|uni(?!n)|eu|one\b|u[xi]\b)/iu;
/** The other way round, an "h" that isn't said: "an honorary fellow". */
const NO_H = /^(?:hono|hones|hour|heir)/iu;
/** Letters whose names start with a vowel's sound, for a word said letter by letter: "an HR". */
const SPELT = /^[AEFHILMNORSX][A-Z]{1,3}\b(?!\s+[A-Z]{2,}\b)/u;

/** A title after "a" or "an", as it's said aloud, or alone where only one person holds it. */
export function aTitle(title: string): string {
  if (ONE_OF.test(title)) return title;
  const vowel =
    SPELT.test(title) || NO_H.test(title) || (/^[aeiou]/iu.test(title) && !YOU_SOUND.test(title));
  return `${vowel ? 'an' : 'a'} ${title}`;
}

/** Their latest job with a title: one they're still in, else the last they left. */
function latest(experience: readonly Role[]): Role | undefined {
  const at = ({ current, end, start }: Role) => (current ? '9999' : (end ?? start ?? ''));
  return experience
    .filter(({ title }) => titleSaid(title) !== '')
    .reduce<Role | undefined>(
      (last, role) => (last === undefined || at(role) > at(last) ? role : last),
      undefined,
    );
}

/** Their latest job and the one they're writing to, in a sentence, and how much of it is theirs. */
function roleLine({
  profile,
  job,
}: LetterOf): { words: string; theirs: number; at: string } | undefined {
  const role = latest(profile.experience);
  if (role === undefined) return undefined;
  const title = aTitle(titleSaid(role.title));
  const company = role.company.trim();
  const at = company === '' ? '' : ` at ${company}`;
  const year = (date: string | null) => date?.slice(0, 4);
  const [start, end] = [year(role.start), year(role.end)];
  const been = role.current
    ? start === undefined
      ? `I’m ${title}${at}`
      : `I’ve been ${title}${at} since ${start}`
    : `I was ${title}${at}${end === undefined ? '' : ` until ${end}`}`;
  const theirs = titleSaid(job.title);
  const to = theirs === '' || theirs.length > LONGEST_TITLE ? 'this role' : `your ${theirs} role`;
  return { words: `${been}, and I’d like to talk about ${to}.`, theirs: been.length, at: company };
}

/** Something they did, said as theirs, with how much of the posting it shares. */
interface Did {
  words: string;
  from: StartFrom;
  shares: number;
  /** As they told it, to tell whether another says the same. */
  told: string;
}

/** Whether two lines say the same: over half of what the shorter one tells is in the other. */
const saysTheSame = (one: string, other: string): boolean =>
  sharedWords(one, other) * 2 > Math.min(sharedWords(one, one), sharedWords(other, other));

/** Something they did where they did it, as they'd say it: "At Parcel, I cut drop-off by 18%." */
function saidAs(line: string, where: string): string | undefined {
  const [first] = sentencesOf(line.replace(LIST_MARKER, ''));
  const did = didIn(first?.words ?? '');
  if (did === undefined) return undefined;
  const words = `${where === '' ? '' : `${where}, `}I ${did.replace(/[.;,:]+$/u, '')}.`;
  return words.length > LONGEST ? undefined : words;
}

/**
 * What they did that the posting asks about, the one that shares most of its words first: a fact
 * they confirmed of a story a letter may tell, other people said by role, or a line of a job or a
 * project on their resume. Of two that share as many, a story's, then the first on the resume;
 * and of two that say the same, as a story and the resume's line it's about do, only the first.
 */
function didFor({ profile, entries, parts, job }: LetterOf): Did[] {
  const posting = postingText(parts);
  const known = [...namedOn(profile), job.company];
  const add = (line: string, where: string, from: StartFrom): Did[] => {
    const words = saidAs(line, where);
    return words === undefined
      ? []
      : [{ words, from, shares: sharedWords(posting, line), told: line }];
  };
  const told = storiesFor(profile, entries, posting).flatMap(({ entry, under }) => {
    const facts = confirmedOf(entry);
    const people = peopleIn(facts, known, entry.people);
    const leave = [...known, ...keptIn(entry.people)];
    const where = `${under.part === 'job' ? 'At' : 'On'} ${entry.where?.name ?? ''}`;
    return facts.flatMap((fact) =>
      add(saidByRole(fact, people, leave), where, { of: 'story', name: nameOf(entry) }),
    );
  });
  const jobs = profile.experience.flatMap(({ company, highlights }) => {
    const name = company.trim();
    return highlights.flatMap((line) => add(line, name && `At ${name}`, { of: 'job', name }));
  });
  const projects = profile.projects.flatMap(({ name, highlights }) =>
    highlights.flatMap((line) => add(line, `On ${name}`, { of: 'project', name })),
  );
  return [...told, ...jobs, ...projects]
    .filter(({ shares }) => shares > 0)
    .sort((one, other) => other.shares - one.shares)
    .reduce<Did[]>(
      (kept, did) => (kept.some(({ told }) => saysTheSame(told, did.told)) ? kept : [...kept, did]),
      [],
    );
}

/** The first sentence of their own words, where it's one they'd say of themself. */
function firstSaid(words: string | undefined): string | undefined {
  const said = sentencesOf(words ?? '')[0]?.words;
  if (said === undefined || said.length > LONGEST) return undefined;
  if (!/(?<![\p{L}\p{N}])(?:I|my)(?![\p{L}\p{N}])/iu.test(said)) return undefined;
  if (said.split(/\s+/u).length < FEWEST_WORDS) return undefined;
  return /[.!?…]["”’)]*$/u.test(said) ? said : `${said}.`;
}

/** What they said drew them to this job, else what they want next, in their words. */
function wanted(
  { profile, entries }: LetterOf,
  jobId: string,
): { words: string; from: StartFrom } | undefined {
  const theirs = (entry: BankEntry) =>
    entry.shelf === 'why' &&
    entry.jobId === jobId &&
    !entry.private &&
    (entry.profileId === null || entry.profileId === profile.id);
  const why = firstSaid(entries.find(theirs)?.words);
  if (why !== undefined) return { words: why, from: { of: 'why' } };
  const wants = firstSaid(wantsOf(entries, profile));
  return wants === undefined ? undefined : { words: wants, from: { of: 'wants' } };
}

/** Some runs in order, each apart from the next: two that touch, or have a space between, are one. */
function apart(text: string, runs: readonly Run[]): Run[] {
  const kept: Run[] = [];
  for (const run of [...runs].sort((one, other) => one.from - other.from)) {
    const last = kept.at(-1);
    if (last !== undefined && text.slice(last.to, run.from).trim() === '') {
      last.to = Math.max(last.to, run.to);
    } else kept.push({ ...run });
  }
  return kept;
}

/**
 * The lines a letter to this job can start with, `MOST_STARTS` at most, the first the best to open
 * with: one of each kind, and where one is missing, something else they did.
 */
export function startsOf(of: LetterOf, jobId: string): Start[] {
  const asks = asksOf(of.job, of.parts);
  const asked = asks?.terms.filter((term) => term.asked) ?? [];
  const terms = (asked.length > 0 ? asked : (asks?.terms ?? []))
    .map(({ shown }) => shown)
    // "Built", in "a design system you've built", isn't what it asks for.
    .filter((term) => term.includes(' ') || didIn(`${term} it`) === undefined);
  /** Where the first `most` characters of some words say what the job asks for. */
  const marksIn = (words: string, most: number, also: readonly string[] = []): Run[] => {
    const text = words.slice(0, most);
    return apart(
      text,
      [...terms, ...also].flatMap((term) => runsOf(text, term)),
    );
  };

  const role = roleLine(of);
  const [did, ...more] = didFor(of);
  const want = wanted(of, jobId);
  // Its own title is in the line whatever they've been: only what theirs shares with it is marked.
  const first: Start | undefined = role && {
    words: role.words,
    from: { of: 'job', name: role.at },
    marks: marksIn(role.words, role.theirs, asks?.title ?? wordsOf(of.job.title)),
  };
  const lines = [did, want, ...more]
    .filter((line) => line !== undefined)
    .map(({ words, from }): Start => ({ words, from, marks: marksIn(words, words.length) }));
  return [...(first === undefined ? [] : [first]), ...lines].slice(0, MOST_STARTS);
}

/**
 * The lines still to add to a letter of `words`: those not in it, while it holds nothing but some
 * of them, each a paragraph. Once they've written anything of their own in it, none.
 */
export function linesLeft(starts: readonly Start[], words: string): readonly Start[] {
  const there = words.trim() === '' ? [] : words.split('\n\n');
  if (!there.every((paragraph) => starts.some((start) => start.words === paragraph))) return [];
  return starts.filter((start) => !there.includes(start.words));
}
