import type { Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import type { Page } from '../../documents/pages';
import type { KeptLetter } from '../../letters/kept-letters';
import type { StartFrom } from './letter-starts';
import { centsOf, payWords } from '../feed/read-words';
import { summaryOf, type FileKind } from './resume-words';

/* The words of a job's cover letter page, as the person reads them. */

/** Why a job has no letter to write: its board gave only the title, or it isn't read. */
export type Unwritable = 'title only' | 'posting unread';

export const UNWRITABLE: Record<Unwritable, string> = {
  'title only': 'Its board gave only the title, so there’s nothing to write a letter to.',
  'posting unread': 'Its posting hasn’t been read yet, so there’s nothing to write a letter to.',
};

export const NO_PROFILE =
  'Add your resume on the Profiles page, and a cover letter can be written for this job here.';

/** Whether any of a letter's paragraphs is their AI's, so what they change in it teaches. */
export const isWritten = ({ paragraphs }: KeptLetter): boolean =>
  paragraphs.some(({ from }) => from !== undefined);

/** Over a letter their AI wrote. */
export const TEACHES =
  'Change any word. What you change is kept, and teaches fillfree how you write.';

/** In the head while a letter has no words, where its downloads come with the first. */
export const KEPT_AS_YOU_TYPE = 'What you write here is kept with this job as you type.';

/** Under the empty letter, over the lines it can start with. */
export const START_WITH = 'Or start with a line of yours.';
/** The same, once one of them is in it. */
export const ADD_ANOTHER = 'Add another line of yours.';
/** After it, where a line has words the posting asks for. */
export const START_MARKED = 'What this job asks for is highlighted.';

/** What a line to start with is from, under it. */
export function startFromWords(from: StartFrom): string {
  switch (from.of) {
    case 'job':
      return from.name === '' ? 'From your job' : `From your job at ${from.name}`;
    case 'project':
      return `From your project ${from.name}`;
    case 'story':
      return from.name === '' ? 'From your story' : `From your story “${from.name}”`;
    case 'wants':
      return 'What you want next';
    case 'why':
      return 'What drew you to this job';
  }
}

export const NOTHING_TO_WRITE_FROM =
  'Your profile doesn’t say enough about work like this for a letter yet.';

/** Why none of their AIs writes the letter, and what one would do, as the resume's page says. */
export function withoutAiWords(why: NoRoute): string {
  switch (why) {
    case 'none-connected':
      return 'With an AI connected, fillfree writes your letter from your stories, in your voice.';
    case 'signed-out':
      return 'Your AI is signed out. Connect it again and it can write your letter, in your voice.';
    case 'needs-stronger':
      return 'Your AI is for small tasks. A stronger one could write your letter, in your voice.';
    case 'needs-structured':
    case 'needs-search':
    case 'too-large':
      return 'None of your AIs can write your letter. Another one could.';
    case 'all-spent':
      return (
        'Your free AIs have used up today’s allowance. Once one is back, it can write your ' +
        'letter, in your voice.'
      );
  }
}

/** The link to settings beside why: to connect one where there's none, or theirs again, else another. */
export const connectWords = (why: NoRoute): string =>
  why === 'none-connected'
    ? 'Connect an AI'
    : why === 'signed-out'
      ? 'Connect your AI again'
      : 'Connect another AI';

/** A paragraph's name for a screen reader, as there's no label on the letter: "Paragraph 2". */
export const paragraphName = (at: number): string => `Paragraph ${String(at + 1)}`;

const WRITES =
  'Your AI writes your letter from your stories, in your voice, about what this job asks.';

/** What asking their AI to write the letter does, and who pays. */
export const writeWords = (offer: Offer): string => `${WRITES} ${payWords(offer)}`;

/** For a screen reader, as the letter their AI wrote takes the old one's place. */
export const landedWords = ({ paragraphs }: KeptLetter): string =>
  `Your letter is here: ${String(paragraphs.length)} ${
    paragraphs.length === 1 ? 'paragraph' : 'paragraphs'
  }.`;

export const CHANGED_SINCE = 'Your profile or this posting has changed since this was written.';

export const NOTHING_SENT =
  'Nothing was sent, as your AI or its price changed since this was shown.';

export const NONE_CAN = 'None of your AIs can do it now, so nothing was sent.';

/** Over the letter, once: what writing one of its paragraphs again costs, and who pays. */
export function againPriceWords({ account, free, price }: Offer): string {
  if (free) return `Writing a paragraph again is free with ${account}.`;
  // An endpoint of their own is named as theirs already ("your endpoint"), and may charge.
  if (account.startsWith('your ')) {
    return `Your ${account.slice('your '.length)} may charge for writing a paragraph again.`;
  }
  if (price === undefined) return `Your ${account} account pays for writing a paragraph again.`;
  return `Writing a paragraph again costs about ${centsOf(price)}¢ on your ${account} account.`;
}

/** Under a paragraph their AI is writing again. */
export const WRITING_AGAIN = 'Writing it again…';

/** For a screen reader, as a paragraph written again takes the old one's place. */
export const againLandedWords = (at: number): string => `${paragraphName(at)} is written again.`;

/** How many words a letter's paragraphs come to, as a person counts them. */
export const wordCountOf = (paragraphs: readonly string[]): number =>
  paragraphs.reduce((count, words) => count + (words.match(/\S+/gu)?.length ?? 0), 0);

/** Whether a letter has words of theirs: one without is still to write. */
export const hasWords = ({ paragraphs }: KeptLetter): boolean =>
  wordCountOf(paragraphs.map(({ words }) => words)) > 0;

/** More words than this, or a second page, is longer than most letters are. */
const LONGEST = 400;

/**
 * How a letter is set, under its words in its head (DESIGN 7, "A thing's head"): "Plain · A4 ·
 * 1 page"; and over about 400 words or a page, "longer than most", as a long one is said, not
 * cut.
 */
export function letterSetOf(template: string, pages: readonly Page[], words: number): string {
  const line = summaryOf(template, pages);
  return words > LONGEST || pages.length > 1 ? `${line}, longer than most` : line;
}

/** "word" or "words", after a letter's count of them. */
export const wordsAfter = (words: number): string => (words === 1 ? 'word' : 'words');

/**
 * A letter's title, for its files and their names: "Linnea Haverkamp, cover letter, Practice
 * Studio", without their name or the employer where it's unsaid.
 */
export function letterTitleOf(name: string | undefined, employer: string): string {
  const company = employer.trim();
  const head = name === undefined ? 'Cover letter' : `${name}, cover letter`;
  return company === '' ? head : `${head}, ${company}`;
}

/** What a letter's file is saved as: its title, and ".pdf" or ".docx". */
export const letterFileNameOf = (title: string, kind: FileKind): string => `${title}.${kind}`;
