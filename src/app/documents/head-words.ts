import { writtenIn } from '../../lib/written-in';

/*
 * The Documents head's words (DESIGN 7, "The Documents head"): how many pages the resume runs to,
 * and a sentence saying what it is and how it's set.
 */

/** With no profile yet. */
export const NO_PROFILE = 'Set up a profile, and it shows here as a resume.';
/** With a profile that has nothing a resume shows. */
export const NOTHING_SET =
  'Add your name and what you’ve done to your profile, and your resume shows here.';

/** The number the line says, on the highlighter: "1 page", or "2 pages". */
export const pageWords = (count: number, locale = writtenIn()): string =>
  count === 1 ? '1 page' : `${count.toLocaleString(locale)} pages`;

/**
 * The sentence under the line: "Your profile as a resume, in Plain on Letter paper. Change your
 * profile and it changes here too." With more than one profile kept, it names the one shown:
 * "Your Deck officer profile", or "Your Second profile" where its name says "profile" already.
 */
export function resumeSentence(template: string, paper: string, named?: string): string {
  const whose =
    named === undefined
      ? 'Your profile'
      : /\bprofile$/iu.test(named)
        ? `Your ${named}`
        : `Your ${named} profile`;
  return `${whose} as a resume, in ${template} on ${paper} paper. Change your profile and it changes here too.`;
}
