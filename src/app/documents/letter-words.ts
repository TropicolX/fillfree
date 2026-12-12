import type { NoRoute } from '../../ai/router';
import type { KeptLetter } from '../../letters/kept-letters';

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

/** The page's lead: a letter their AI wrote teaches how they write; their own is kept. */
export const leadWords = (letter: KeptLetter): string =>
  isWritten(letter)
    ? 'Change any word. What you change is kept, and teaches fillfree how you write.'
    : 'What you write here is kept with this job as you type.';

export const NOTHING_TO_WRITE_FROM =
  'Your profile doesn’t say enough about work like this for a letter yet.';

/** Why none of their AIs writes the letter, and what one would do, as the resume's page says. */
export function withoutAiWords(why: NoRoute): string {
  switch (why) {
    case 'none-connected':
      return 'With an AI connected, fillfree writes your letter from your stories, in your voice.';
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

/** The link to settings beside why: to connect one where there's none, else another. */
export const connectWords = (why: NoRoute): string =>
  why === 'none-connected' ? 'Connect an AI' : 'Connect another AI';

/** A paragraph's name for a screen reader, as there's no label on the letter: "Paragraph 2". */
export const paragraphName = (at: number): string => `Paragraph ${String(at + 1)}`;
