/**
 * Every error fillfree shows (DESIGN.md section 7, SPEC 4.15): its code, its cause, and its words.
 *
 * An error is fillfree, the person's AI, a site or the browser not doing what fillfree meant it to.
 * A line asking them to change what they typed, a pause that's working, and a record of what
 * happened aren't errors, and have no code.
 *
 * A code is "E" and three digits, and its hundred says where the cause is: E1 fillfree's own data
 * on this device, E2 their AI, E3 the page and the run, E4 files, E5 the browser and the device,
 * E6 job boards and other sites. One code is one cause shown in one way: the same words for the
 * same cause share it. A code is never given to another error, and stays when its words change.
 */
export interface ErrorEntry {
  readonly code: string;
  /** What went wrong, for whoever reads a report with this code. */
  readonly cause: string;
  /** What the person reads. */
  readonly words: string;
}

export const ERRORS = {
  storySaved: {
    code: 'E101',
    cause: 'A change to a story, from its editor or one of its switches, wasn’t saved.',
    words: 'fillfree couldn’t save that. Try again.',
  },
  storyDeleted: {
    code: 'E102',
    cause: 'A story wasn’t deleted.',
    words: 'fillfree couldn’t delete it. Try again.',
  },
  storiesMerged: {
    code: 'E103',
    cause: 'Two stories weren’t merged into one.',
    words: 'fillfree couldn’t merge them. Try again.',
  },
  mergeUndone: {
    code: 'E104',
    cause: 'Undoing a merge didn’t put the two stories back.',
    words: 'fillfree couldn’t put the stories back. Try again.',
  },
  deleteUndone: {
    code: 'E105',
    cause: 'Undoing a delete didn’t put the story back.',
    words: 'fillfree couldn’t put the story back. Try again.',
  },
  storyKept: {
    code: 'E106',
    cause: 'A story added a step at a time, from one of the ways to add them, wasn’t kept.',
    words: 'fillfree couldn’t keep it. Try again.',
  },
  usesRead: {
    code: 'E107',
    cause: 'The applications a story was used in couldn’t be read.',
    words: 'fillfree couldn’t read where it was used. Reload the page to try again.',
  },
} as const satisfies Readonly<Record<string, ErrorEntry>>;

export type ErrorName = keyof typeof ERRORS;

/** A failure's words with its code, for where no line can sit under them, as in a toast. */
export const withCode = ({ words, code }: ErrorEntry) => `${words} Code ${code}.`;
