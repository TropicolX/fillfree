/** One line of a resume's text, in reading order, with what its look says about it. */
export interface ResumeLine {
  text: string;
  /** Marked out as a heading: a heading style, or type larger than the body's. */
  heading: boolean;
  /** Set in bold all through. */
  bold: boolean;
  /** The addresses of the links over its words, left to right: "mailto:…", "https://…". */
  links?: readonly string[];
}

export type ResumeProblem = 'unsupported' | 'unreadable' | 'empty';

/**
 * Why a file couldn't be read as a resume. `message` is written for the person, and `code` is the
 * error's (DESIGN.md section 7); a file of a kind fillfree doesn't read is theirs to change, and
 * has none.
 */
export class ResumeError extends Error {
  override name = 'ResumeError';
  readonly code: string | undefined;
  constructor(
    readonly problem: ResumeProblem,
    { words, code }: { words: string; code?: string },
  ) {
    super(words);
    this.code = code;
  }
}
