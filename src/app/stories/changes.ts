import type { BankEntry, Said } from '../../bank/entry';
import type { StoryTheme } from '../../questions/themes';
import type { StoryEdit } from './edited';
import type { Answers } from './merged';

/** What the Stories page changes in a story, each saved to the bank as the person makes it. */
export interface StoryChanges {
  /** Gives a story the themes it's a good answer for, in place of the ones it had. */
  themes: (id: string, themes: readonly StoryTheme[]) => Promise<void>;
  /** Keeps a story out of answers and away from any model, or lets it back in. */
  private: (id: string, on: boolean) => Promise<void>;
  /** Says who the people a story names are, in place of what it said (SPEC 4.14). */
  people: (id: string, people: readonly Said[]) => Promise<void>;
  /** Sends a story's sums of money as told, or by how big they are (SPEC 4.14). */
  exactFigures: (id: string, on: boolean) => Promise<void>;
  /** Saves what the person changed in its name, words and facts (`edited`). */
  edit: (id: string, edit: StoryEdit) => Promise<void>;
  /** Deletes a story. */
  delete: (id: string) => Promise<void>;
  /**
   * Merges one story into another (`mergeInto`), with the person's answer to each of their clashes,
   * and gives back the two as they were, for "Undo".
   */
  merge: (keptId: string, otherId: string, answers: Answers) => Promise<readonly BankEntry[]>;
  /** Puts back stories as they were before they were deleted or merged, for "Undo". */
  restore: (...stories: BankEntry[]) => Promise<void>;
}
