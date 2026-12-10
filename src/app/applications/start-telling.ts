import type { StoryFields } from '../../bank/entry';
import { storyFields, type StoryDraft } from '../panel/story';

/**
 * Keeping what the step's story cards are told before the queue starts (DESIGN 7), as the side
 * panel's are kept: one entry a card, made by its first keep and changed by each after it, with
 * all the card has been told. A keep that fails is tried again by the next.
 */
export function storyKeeping(keep: (story: StoryFields, id?: string) => Promise<{ id: string }>) {
  const told = new Map<string, { draft: StoryDraft; id?: string; saving: Promise<void> }>();
  return {
    /** Keeps the story a card has been told so far, by the card's key, for its question. */
    keep: (key: string, question: string, draft: StoryDraft): Promise<void> => {
      const story = told.get(key) ?? { draft: {}, saving: Promise.resolve() };
      told.set(key, story);
      story.draft = { ...story.draft, ...draft };
      const fields = storyFields(story.draft, question);
      story.saving = story.saving
        .then(async () => {
          story.id = (await keep(fields, story.id)).id;
        })
        .catch(() => undefined);
      return story.saving;
    },
    /** Over once what a card was told is kept, or couldn't be. */
    kept: (key: string): Promise<void> => told.get(key)?.saving ?? Promise.resolve(),
  };
}
