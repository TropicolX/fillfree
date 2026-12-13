import { z } from 'zod';
import type { PageText } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { BankEntry } from '../bank/entry';
import { joined } from '../jobs/fit/profile-text';
import {
  confirmedOf,
  type LetterOf,
  resumeOf,
  RULES,
  type Sent,
  spellingWords,
  storiesFor,
  structured,
  type Tagged,
} from '../letters/request';
import { postingText } from '../research/ai-hooks';
import { hasGeneralSums, madeGeneral, SUMS_WORDS } from '../writing/figures';
import { keptIn, namedOn, peopleIn, saidByRole } from '../writing/people';

/*
 * The one request that writes a note to someone at the company an application is for (SPEC 4.10;
 * DESIGN 7, "Writing to them"): the job and its posting, whether they've applied, what drew them
 * to it, their resume, the one story that fits the posting best and how they write. fillfree
 * writes the greeting and the sign-off; their AI writes the sentences between, and the subject.
 * The person it's to is sent by what they do, never by name.
 */

/** What their AI gives: the email's subject, and the note's sentences. Code holds both. */
export const ModelNote = z.object({ subject: z.string(), words: z.string() });
export type ModelNote = z.infer<typeof ModelNote>;

/** What a note is written from: what a letter is, and what's known of the application. */
export interface NoteOf extends LetterOf {
  /** What the person it's to does, where it's kept ("recruiter"). */
  role?: string | undefined;
  /** Whether they've applied: anywhere on the board past Saved. */
  applied: boolean;
  /** What drew them to it, in their words (`whyDraft`), never the pay; empty where unsaid. */
  why: string;
}

/** What the usage log names a note's request. */
export const NOTE_TASK = 'write a note to someone at the company';
/** The most a note's answer is taken to be, in tokens, its thinking with it. */
export const NOTE_OUTPUT_TOKENS = 800;
/** The most characters of the posting and of the resume a note sends: it tells one thing. */
const MOST_POSTING = 6_000;
const MOST_RESUME = 8_000;

const SYSTEM = [
  'You write a short note from someone applying for a job to a person at the company, in the applicant’s own voice, from the job, what drew them to it, and their resume and stories. fillfree adds the greeting and the sign-off itself: write neither.',
  'Write three to five sentences, under 110 words in all, as one paragraph: the role, and that they’ve applied or are applying, as the task says; one reason they want it or would do it well, from what drew them or from one job, project or story; and a small ask of the person, such as a question about the team or a short call. Speak to the person as "you", and say nothing of them beyond what they do.',
  ...RULES,
  'Jobs, projects and stories start with a tag in brackets, such as [J1] or [T1]: never write the tags. Give "subject": the email’s subject, naming the role in under eight words; and "words": the sentences.',
].join(' ');

/** Some text as a page of the request, where it has words. */
const page = (source: string, text: string): PageText[] =>
  text.trim() === '' ? [] : [{ source, text }];

/**
 * How the request says what's theirs: the other people in their story and their words on what
 * drew them said by who they are, never by name (SPEC 4.14), and sums of money by how big they
 * are, unless the story keeps them as told.
 */
function sayingOf(of: NoteOf, stories: readonly BankEntry[]) {
  const known = [...namedOn(of.profile), of.job.company].filter((name) => name.trim() !== '');
  const told = stories.flatMap(({ people }) => people);
  const people = peopleIn([...stories.flatMap(confirmedOf), of.why], known, told);
  const leave = [...known, ...keptIn(told)];
  return {
    fact: (entry: BankEntry, text: string) =>
      saidByRole(entry.exactFigures ? text : madeGeneral(text), people, leave),
    theirs: (text: string) => saidByRole(madeGeneral(text), people, leave),
  };
}

/**
 * The request a note sends their AI, and what was sent in it, for what its answer may name: the
 * same whether it's offered or asked, so what asking costs is said of what's sent. None where
 * there's nothing of theirs to write from: no job or project, no story, and nothing on what drew
 * them.
 */
export function noteRequest(of: NoteOf): { task: Task<ModelNote>; sent: Sent } | undefined {
  const posting = postingText(of.parts).slice(0, MOST_POSTING);
  const resume = resumeOf(of.profile, MOST_RESUME);
  // With no posting, the story that fits is the one that shares most with the role's name.
  const [story] = storiesFor(of.profile, of.entries, posting === '' ? of.job.title : posting);
  if (resume.tags.size === 0 && story === undefined && of.why.trim() === '') return undefined;
  const saying = sayingOf(of, story === undefined ? [] : [story.entry]);
  const tags = new Map<string, Tagged>(resume.tags);
  if (story !== undefined)
    tags.set('T1', { part: 'story', entry: story.entry, under: story.under });
  const told =
    story === undefined
      ? ''
      : `[T1] At ${story.entry.where?.name ?? ''} (${story.placed}): ${confirmedOf(story.entry)
          .map((fact) => saying.fact(story.entry, fact))
          .join('; ')}`;
  const why = saying.theirs(of.why);
  const voice = (of.voice ?? []).map(saying.theirs);
  const pages: PageText[] = [
    ...page('the job', joined([of.job.title, of.job.company, of.job.place], ', ')),
    ...page('what the person the note is to does', of.role ?? ''),
    ...page('job posting', posting),
    ...page('what drew them to the job, in their words', why),
    ...page('the person’s resume', resume.text),
    ...page('the person’s story', told),
    ...page('how they write, from their own writing and their choices', voice.join('\n')),
  ];
  const task = [
    spellingWords(voice),
    pages.some(({ text }) => hasGeneralSums(text)) ? SUMS_WORDS : undefined,
    of.applied
      ? 'They’ve applied for the job above.'
      : 'They haven’t applied for the job above yet, and are applying.',
    'Write their note to the person at the company, and its subject.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  return {
    task: structured(NOTE_TASK, 'note', ModelNote, { system: SYSTEM, task, pages }),
    sent: { posting, tags, theirs: [resume.text, told, why].join('\n') },
  };
}
