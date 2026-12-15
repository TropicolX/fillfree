import type { Profile } from '../profiles/profile';
import type { Block } from './flow';
import { pagesOf, type Page } from './pages';
import { PLAIN, type Content, type SetResume, type Type } from './plain';
import type { TemplateId } from './template-ids';
import { TEMPLATES, type FacesByTypeface } from './templates';

/*
 * A cover letter set in a resume template: the template's header as its letterhead, then the
 * letter in block form, each part from the left: the date, who it's to, the greeting, each
 * paragraph, the sign-off and the name. Its measures are in points.
 */

/** A cover letter's words, as they left them, in the order it reads. */
export interface LetterText {
  readonly date: string;
  /** Who it's to, a line each: the employer, then where. */
  readonly to: readonly string[];
  readonly greeting: string;
  readonly paragraphs: readonly string[];
  readonly signOff: string;
  readonly name: string;
}

/** A letter's words as it's kept: its frame, and its paragraphs as they left them. */
export const letterTextOf = (
  frame: Omit<LetterText, 'paragraphs'>,
  paragraphs: readonly string[],
): LetterText => ({
  date: frame.date,
  to: frame.to,
  greeting: frame.greeting,
  paragraphs,
  signOff: frame.signOff,
  name: frame.name,
});

/** A part of a letter: its words, the space above it, and whether it's kept with what follows. */
interface Part {
  readonly words: string;
  readonly above: number;
  readonly keepWithNext: boolean;
}

/**
 * The type a letter is set in, in every template: Plain's entries', 10.5 points on 15. A letter is
 * prose read through, a step up from a resume's body of short lines looked over; and at one size,
 * the letter its AI writes keeps to a page in every template, Spacious's margins and all.
 */
const LETTER_TYPE: Type = PLAIN.type.entry;

/**
 * The paragraphs typed in one of a letter's: a blank line between two starts another, as in a
 * letter of their own, written in one box.
 */
const paragraphsIn = (words: string): string[] => words.split(/\n\s*\n/u);

/**
 * `letter` as a template sets it under its header, in `LETTER_TYPE`: a line's space between the
 * date, who it's to and the greeting, and before the name, and a little less between paragraphs,
 * those typed in one with a blank line between them too. A part with no words is left out.
 */
export const letterContent =
  (letter: LetterText): Content =>
  ({ regular }, { gaps }): Block[] => {
    const body = LETTER_TYPE;
    const line = body.leading;
    const between = Math.round(body.leading * 0.6);
    const parts: Part[] = [
      { words: letter.date, above: line, keepWithNext: true },
      ...letter.to
        .filter((words) => words.trim() !== '')
        .map((words, at) => ({ words, above: at === 0 ? line : 0, keepWithNext: true })),
      { words: letter.greeting, above: line, keepWithNext: true },
      ...letter.paragraphs
        .flatMap(paragraphsIn)
        .map((words) => ({ words, above: between, keepWithNext: false })),
      { words: letter.signOff, above: between, keepWithNext: true },
      { words: letter.name, above: line, keepWithNext: false },
    ].filter(({ words }) => words.trim() !== '');
    return parts.flatMap(({ words, above, keepWithNext }, at): Block[] => [
      // Under the header, as far as a section's heading is under it, and a line more.
      ...(at === 0 || above > 0
        ? [{ kind: 'space', height: at === 0 ? gaps.section + line : above } as const]
        : []),
      {
        kind: 'paragraph',
        runs: [{ text: words.trim(), face: regular, size: body.size }],
        leading: body.leading,
        keepWithNext,
      },
    ]);
  };

/** `letter` set in `template`, under its header for `profile`, in `faces`. */
export const setLetter = (
  template: TemplateId,
  profile: Profile,
  letter: LetterText,
  faces: FacesByTypeface,
): SetResume => TEMPLATES[template].set(profile, faces, letterContent(letter));

/** `letter` set as `setLetter` sets it, and the pages it prints on. */
export function letterPages(
  template: TemplateId,
  profile: Profile,
  letter: LetterText,
  faces: FacesByTypeface,
): { set: SetResume; pages: readonly Page[] } {
  const set = setLetter(template, profile, letter, faces);
  return { set, pages: pagesOf(set.layout, set.flows).pages };
}
