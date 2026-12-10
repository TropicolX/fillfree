import type { Profile } from '../profiles/profile';
import type { BankEntry } from './entry';

/*
 * New facts in what the person wrote (SPEC 4.14's passive capture: "when a typed answer or an edit
 * to a draft contains a new fact ("I mentored two juniors"), fillfree offers "save this as a
 * story?""), found in code, so it works without an AI. A fact is a sentence of theirs where they
 * did something that changed something, with a figure: they're in it, a result, and a number. One
 * already on their resume or in their bank isn't new.
 */

/** They're in it: "I", "we", "my team", "our crew". */
const THEM = /\b(i|we|my (team|crew|group|unit)|our (team|crew|group|unit))\b/i;

/**
 * A figure: a number, a share, or a count in words, as a whole word in any language's letters:
 * "Tenía" isn't "ten".
 */
const FIGURE =
  /(\d|(?<![\p{L}\p{N}])(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|dozens?|hundreds?|thousands?|half|twice|double|triple)(?![\p{L}\p{N}]))/iu;

/** A result: something they did that changed something. */
const RESULT =
  /\b(led|mentored|trained|coached|taught|hired|built|rebuilt|launched|shipped|founded|started|cut|reduced|saved|grew|raised|increased|doubled|tripled|halved|won|fixed|managed|ran|organi[sz]ed|delivered|brought|moved|wrote|designed|planned)\b/i;

/** The fewest and most words a fact's sentence has: shorter says nothing, longer is a story already. */
const FEWEST = 3;
const MOST = 40;

/** The longest a fact can be: as long as the bank keeps one (`Fact`), so it's kept as written. */
const LONGEST = 200;

/** Words compared as words: lower case, marks gone, spaces single. */
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}'%\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Each sentence of some writing, as the person wrote it: split at a stop or a new line. */
const sentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim().replace(/[.!?]+$/, ''))
    .filter((sentence) => sentence !== '');

/**
 * What fillfree already knows of them, each line apart as plain words: their resume's summary,
 * jobs, projects and schooling, and their bank. Apart, so a match never runs from one into the
 * next.
 */
export function knownOf(profile: Profile | undefined, entries: readonly BankEntry[]): string[] {
  const resume =
    profile === undefined
      ? []
      : [
          profile.summary,
          ...profile.experience.flatMap((job) => [job.title, job.summary, ...job.highlights]),
          ...profile.projects.flatMap((project) => [
            project.name,
            project.summary,
            ...project.highlights,
          ]),
          ...profile.education.flatMap((school) => school.highlights),
        ];
  const bank = entries.flatMap((entry) => [
    entry.label,
    entry.words,
    ...entry.facts.map(({ text }) => text),
  ]);
  return [...resume, ...bank].map(plain).filter((line) => line !== '');
}

/** Whether a known line holds these words, as whole words: "by 3" isn't in "by 30%". */
const holds = (line: string, words: string) => ` ${line} `.includes(` ${words} `);

/**
 * The facts in what the person wrote that fillfree doesn't know yet (`knownOf`), each as their
 * own sentence, in the order written, once each. Never one with an email or a web address in it.
 */
export function newFacts(written: string, known: readonly string[]): string[] {
  const found: string[] = [];
  for (const sentence of sentences(written)) {
    const words = sentence.split(/\s+/).length;
    if (words < FEWEST || words > MOST || sentence.length > LONGEST) continue;
    if (/@|https?:|www\./i.test(sentence)) continue;
    if (!THEM.test(sentence) || !FIGURE.test(sentence) || !RESULT.test(sentence)) continue;
    const said = plain(sentence);
    // A resume line leaves out its subject ("Trained three deckhands"), so one is known without
    // it too.
    const done = said.replace(/^(i|we|my \S+|our \S+) /, '');
    if (known.some((line) => holds(line, said) || holds(line, done))) continue;
    if (found.some((each) => plain(each) === said)) continue;
    found.push(sentence);
  }
  return found;
}

/**
 * What they typed themselves of a draft they were given (a tap card's), for the facts in it:
 * their line, and each sentence of what they used that the draft didn't have, as one they
 * changed or added. A sentence fillfree wrote and they left is fillfree's, not theirs.
 */
export function typedOf(used: string, draft: string, line: string): string {
  const drafted = new Set(sentences(draft).map(plain));
  return [line, ...sentences(used).filter((sentence) => !drafted.has(plain(sentence)))]
    .filter((each) => each.trim() !== '')
    .join('\n');
}
