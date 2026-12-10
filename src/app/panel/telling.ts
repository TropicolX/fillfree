import type { UsageApplication } from '../../ai/usage-log';
import type { Answers } from '../../engine/plan';
import { sparksFor } from '../../questions/sparks';
import type { Card } from './cards';
import type { Desk } from './desk';
import { applicationAt } from './drafts';
import type { Applying, PanelServices } from './seen';
import { storyFields, wheresFrom, type StoryDraft } from './story';
import type { Said } from '../../bank/entry';
import { namedOn } from '../../writing/people';

/** What the story card's question is chosen from: the answer bank, and the kinds turned off. */
export type StoryAsking = Awaited<ReturnType<NonNullable<PanelServices['stories']>['asking']>>;

/** The story a card closed with, kept: where it was told, its card, and its entry. */
interface Kept {
  tabId: number;
  title: string;
  question: string;
  cardId: string;
  id: string;
}

/** A story told on this panel: its entry once kept, what it says so far, and whether it closed. */
interface Told {
  id?: string;
  /**
   * All it's been told here, each card's draft laid over the last: a card shown again from its
   * start (after a tab away, say) adds to the story and never empties it.
   */
  draft: StoryDraft;
  words: string;
  closed: boolean;
  /** The last save, which the next waits for, so the first save's entry is the one changed. */
  saving: Promise<void>;
}

/** Where a story was told: the tab, the application's title there, and the question. */
const placeOf = (tabId: number, title: string, question: string): string =>
  JSON.stringify([tabId, title, question]);

/**
 * The story card in the side panel (SPEC 4.14): what it shows, and keeping what it's told. Each story is held for the panel's life by where it was told, so a fresh look at the same
 * form carries on with the same entry, a card closed stays closed, and another application asking
 * the same question never changes this one's story.
 */
export function telling(
  desk: Pick<Desk, 'seen' | 'show'>,
  stories: PanelServices['stories'],
  turnOffKind: PanelServices['turnOffKind'],
) {
  const told = new Map<string, Told>();
  const afresh = (): Told => ({ draft: {}, words: '', closed: false, saving: Promise.resolve() });
  // The application each card's story is told at, by where it is: its request is logged under it.
  const applications = new Map<string, UsageApplication | undefined>();
  const toldAt = (place: string): Told => {
    const known = told.get(place);
    if (known !== undefined) return known;
    const fresh = afresh();
    told.set(place, fresh);
    return fresh;
  };
  /** The story the panel shows now, and where it was told. */
  const shown = () => {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.story === null) return undefined;
    return { seen, story: seen.story, at: placeOf(seen.tabId, seen.title, seen.story.question) };
  };

  /** Closes the card shown, saying whether there was one. */
  const close = (): boolean => {
    const now = shown();
    if (now === undefined) return false;
    const story = toldAt(now.at);
    story.closed = true;
    desk.show({ ...now.seen, story: { ...now.story, closed: true, told: story.words } });
    return true;
  };

  return {
    /** Read beside the look's other reads; nothing where it can't be read, and no card then. */
    asking: (): Promise<StoryAsking | undefined> =>
      stories?.asking().catch(() => undefined) ?? Promise.resolve(undefined),

    /**
     * The story card a look shows, on the question the application's capture went to
     * (`captureFor`, chosen once by the panel): its sparks, where it could have been, and what
     * was told here before. `taps` are their AI's for the question, where it sorted it.
     */
    storyOf: (
      { tabId, title, address }: { tabId: number; title: string; address?: string | undefined },
      card: Card,
      answers: Answers,
      asking: StoryAsking | undefined,
      taps: readonly string[] = [],
    ): Applying['story'] => {
      if (stories === undefined) return null;
      const place = placeOf(tabId, title, card.question);
      applications.set(place, applicationAt(address, title));
      const kept = told.get(place);
      return {
        id: card.id,
        question: card.question,
        sparks: sparksFor(card.question, taps),
        wheres: wheresFrom(answers.profile),
        // What the profile names, and its skills: no one the card asks who they are.
        known: [
          ...namedOn(answers.profile),
          ...(answers.profile?.skills ?? []).map(({ name }) => name),
        ],
        canHear: stories.hear !== undefined && asking?.canHear === true,
        closed: kept?.closed ?? false,
        told: kept?.words ?? '',
      };
    },

    /**
     * Keeps what the story card has been told so far in the answer bank: one entry, made by the
     * first save and changed by each after it, with all it's been told here. A save that fails is
     * tried again by the next.
     */
    keep: (draft: StoryDraft): Promise<void> => {
      const now = shown();
      if (stories === undefined || now === undefined) return Promise.resolve();
      const story = toldAt(now.at);
      story.draft = { ...story.draft, ...draft };
      const fields = storyFields(story.draft, now.story.question);
      story.words = fields.words;
      story.saving = story.saving
        .then(async () => {
          story.id = (await stories.keep(fields, story.id)).id;
        })
        .catch(() => undefined);
      return story.saving;
    },

    /**
     * What the person's AI hears in a story, for the card's check of the facts, with the people in
     * it as they said who they are: none where there's nothing to hear it with, or it fails, and
     * the check is then left out. Asked for the application the card shown is at, as its request
     * counts toward that application's (SPEC 4.14's request budget).
     */
    hear: (words: string, told: readonly Said[]): Promise<readonly string[]> => {
      const now = shown();
      const application = now === undefined ? undefined : applications.get(now.at);
      return stories?.hear?.(words, told, application).catch(() => []) ?? Promise.resolve([]);
    },

    /**
     * Closes the story card once what it's been told is saved: its question's own card asks it
     * now, offering what they told it. `then` is given the entry kept, where the story has words,
     * before the card closes, so the question's card comes with what it brings (the payoff). The
     * story is closed where it was told even where the panel has moved on meanwhile, and shown
     * closed where it's still the card shown.
     */
    close: async (then?: (kept: Kept) => Promise<void>): Promise<void> => {
      const now = shown();
      if (now === undefined) return;
      const story = toldAt(now.at);
      await story.saving;
      if (then !== undefined && story.id !== undefined && story.words !== '') {
        await then({
          tabId: now.seen.tabId,
          title: now.seen.title,
          question: now.story.question,
          cardId: now.story.id,
          id: story.id,
        }).catch(() => undefined);
      }
      story.closed = true;
      const after = shown();
      if (after?.at === now.at) {
        desk.show({ ...after.seen, story: { ...after.story, closed: true, told: story.words } });
      }
    },

    /**
     * Starts the story at a question afresh, for a story card the person asked for on its own
     * card: what's told next is a new story, and one told there before stays as it was kept.
     */
    restart: (tabId: number, title: string, question: string): void => {
      told.set(placeOf(tabId, title, question), afresh());
    },

    /**
     * "Don't ask me this kind again" on the story card: kept as a setting, and the card closed,
     * for the question's own card to ask it. What it was told is still kept.
     */
    turnOff: async (): Promise<void> => {
      if (!close()) return;
      await turnOffKind?.('a-time-when').catch(() => undefined);
    },
  };
}
