import type { StoryFields } from '../../bank/entry';
import { storyFields, type StoryDraft } from '../panel/story';

/**
 * Keeping what the step's story cards are told before the queue starts (DESIGN 7), as the side
 * panel's are kept: one entry a card, made by its first keep and changed by each after it, with
 * all the card has been told. A keep that fails is tried again by the next, and as the card is done.
 */
export function storyKeeping(keep: (story: StoryFields, id?: string) => Promise<{ id: string }>) {
  interface Telling {
    question: string;
    draft: StoryDraft;
    id?: string;
    saving: Promise<void>;
    /** Why the last keep failed, where it did. */
    failed?: unknown;
  }
  const told = new Map<string, Telling>();
  const write = (story: Telling): Promise<void> => {
    const fields = storyFields(story.draft, story.question);
    story.saving = story.saving.then(async () => {
      try {
        story.id = (await keep(fields, story.id)).id;
        delete story.failed;
      } catch (error) {
        story.failed = error;
      }
    });
    return story.saving;
  };
  return {
    /** Keeps the story a card has been told so far, by the card's key, for its question. */
    keep: (key: string, question: string, draft: StoryDraft): Promise<void> => {
      const story = told.get(key) ?? { question, draft: {}, saving: Promise.resolve() };
      told.set(key, story);
      story.draft = { ...story.draft, ...draft };
      return write(story);
    },
    /** Over once what a card was told is kept, tried again where it wasn't; rejects where it can't be. */
    kept: async (key: string): Promise<void> => {
      const story = told.get(key);
      if (story === undefined) return;
      await story.saving;
      if (!('failed' in story)) return;
      await write(story);
      if ('failed' in story) throw story.failed;
    },
  };
}
