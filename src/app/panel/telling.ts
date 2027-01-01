import type { Steps, Where } from '../../bank/entry';
import type { Answers } from '../../engine/plan';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { Moment } from '../../questions/choices/suggested';
import { namedOn } from '../../writing/people';
import type { Card } from './cards';
import type { Desk } from './desk';
import type { Applying, PanelServices, Seen } from './seen';
import { tappedFields, wheresFrom } from './story';
import { applicationAt } from './drafts';
import { choicesAt, type Begun } from './three-taps';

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

/** What came of a question's story card on this panel: whether it closed, and what it was told. */
interface Told {
  words: string;
  closed: boolean;
}

const NOT_YET: Told = { words: '', closed: false };

/** The application a request is logged against, where there's one. */
type Application = ReturnType<typeof applicationAt>;

/** Where a story was told: the tab, the application's title there, and the question. */
const placeOf = (tabId: number, title: string, question: string): string =>
  JSON.stringify([tabId, title, question]);

/**
 * The story card in the side panel (SPEC 4.14): what it shows, and keeping what it's told. What
 * came of each is held for the panel's life by where it was told, so a card closed stays closed
 * after a fresh look at the same form, and another application asking the same question has a card
 * of its own. Their AI is asked once for each what could be tapped, as its form is read.
 */
export function telling(
  desk: Pick<Desk, 'seen' | 'show'>,
  stories: PanelServices['stories'],
  turnOffKind: PanelServices['turnOffKind'],
) {
  const told = new Map<string, Told>();
  /** Each card not done yet as they left it, for it to be as it was after a look at another tab. */
  const begun = new Map<string, Begun>();
  /**
   * What their AI suggests could be tapped, asked once for each card and who it was asked for: none
   * until it comes. Another profile's are another person's as far as a story goes.
   */
  const suggested = new Map<string, { from: string; moments: readonly Moment[] }>();
  /** The story the panel shows now, and where it's told. */
  const shown = () => {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.story === null) return undefined;
    return { seen, story: seen.story, at: placeOf(seen.tabId, seen.title, seen.story.question) };
  };

  /** Closes a story card where it was, whatever the panel has moved on to, with what it was told. */
  const closeAt = (at: string, words: string): void => {
    told.set(at, { words, closed: true });
    begun.delete(at);
    const now = shown();
    if (now?.at === at) {
      desk.show({ ...now.seen, story: { ...now.story, closed: true, told: words } });
    }
  };

  /** Says what went wrong with a story's question, where the panel still shows it. */
  const say = (at: string, said: NonNullable<Applying['said']>): void => {
    const now = shown();
    if (now?.at === at) desk.show({ ...now.seen, said });
  };

  /**
   * The panel with what their AI suggested for the story card on it, which whatever waited on the
   * page as it came didn't see.
   */
  const latest = (seen: Seen): Seen => {
    if (seen.is !== 'application' || seen.story?.writes !== true) return seen;
    const { story } = seen;
    const theirs = suggested.get(placeOf(seen.tabId, seen.title, story.question))?.moments ?? [];
    return theirs.length === 0 ? seen : { ...seen, story: { ...story, theirs } };
  };

  /**
   * Asks their AI what could be tapped for a card, once for the profile in use and the job the
   * story is taken to be at (`where`), and offers it where the card still is. With no profile
   * there's nothing to suggest from yet.
   */
  const ask = (
    at: string,
    question: string,
    { id }: Pick<Profile, 'id'>,
    where: string | undefined,
    by: Application,
  ): void => {
    const from = JSON.stringify([id, where]);
    if (stories?.suggest === undefined || suggested.get(at)?.from === from) return;
    suggested.set(at, { from, moments: [] });
    void stories
      .suggest(question, where, by)
      .catch(() => [])
      .then((moments) => {
        if (suggested.get(at)?.from !== from) return;
        suggested.set(at, { from, moments });
        // On its card, where that's still what the panel shows (`latest`).
        desk.show(desk.seen());
      });
  };

  /**
   * Keeps the story as it was told, as one entry of the answer bank, and closes its card: the
   * question's own card asks it now, offering what they told it. `then` is given the entry kept
   * before the card closes, so the question's card comes with what it brings (the payoff). A
   * story that can't be kept is still offered as they told it, and that it wasn't is said. The
   * card is the one shown (`now`), unless the panel may have moved on since it was told.
   */
  const tell = async (
    steps: Steps,
    where: Where | undefined,
    then?: (kept: Kept) => Promise<void>,
    now = shown(),
  ): Promise<void> => {
    if (stories === undefined || now === undefined) return;
    const { seen, story, at } = now;
    const fields = tappedFields(steps, {
      question: story.question,
      known: story.known,
      ...(where === undefined ? {} : { where }),
    });
    const kept = await stories.keep(fields).catch((error: unknown) => {
      logger.error('Panel: a story told on its card wasn’t kept', error);
      return undefined;
    });
    if (kept !== undefined) {
      await then?.({
        tabId: seen.tabId,
        title: seen.title,
        question: story.question,
        cardId: story.id,
        id: kept.id,
      });
    }
    closeAt(at, fields.words);
    if (kept === undefined) say(at, { id: story.id, what: 'story-unkept' });
  };

  /** Closes the story card with nothing told: the question's own card asks it. */
  const skip = (): void => {
    const now = shown();
    if (now !== undefined) closeAt(now.at, '');
  };

  /**
   * Closes it for them to write the answer: the question's own card drafts nothing, and offers what
   * they'd said in their own words (`steps`), where they had.
   */
  const type = async (steps: Steps | undefined, where: Where | undefined): Promise<void> => {
    if (steps === undefined) skip();
    else await tell(steps, where);
  };

  return {
    latest,

    /** Read beside the look's other reads; nothing where it can't be read, and no card then. */
    asking: (): Promise<StoryAsking | undefined> =>
      stories?.asking().catch(() => undefined) ?? Promise.resolve(undefined),

    /**
     * The story card a look shows, on the question the application's capture went to
     * (`captureFor`, chosen once by the panel): what can be tapped, where it could have been, and
     * what was told here before.
     */
    storyOf: (
      { tabId, title, address }: { tabId: number; title: string; address?: string | undefined },
      card: Card,
      { profile }: Answers,
      asking: StoryAsking | undefined,
    ): Applying['story'] => {
      if (stories === undefined) return null;
      const at = placeOf(tabId, title, card.question);
      const { words, closed } = told.get(at) ?? NOT_YET;
      const wheres = wheresFrom(profile);
      const writes = asking?.canHear === true;
      // Asked as the form is read, for its choices to be there by the time the card is.
      if (writes && !closed && profile !== undefined)
        ask(at, card.question, profile, wheres.firstWords, applicationAt(address, title));
      return {
        id: card.id,
        question: card.question,
        choicesAt: choicesAt(card.question, profile),
        // What has come is put on it as it's shown (`latest`).
        theirs: [],
        wheres,
        // What the profile names, and its skills: nobody, where they say one themselves.
        known: [...namedOn(profile), ...(profile?.skills ?? []).map(({ name }) => name)],
        writes,
        begun: () => begun.get(at),
        closed,
        told: words,
      };
    },

    tell,
    skip,
    type,

    /** Holds the card shown as it is now. */
    hold: (now: Begun): void => {
      const open = shown();
      if (open !== undefined && !open.story.closed) begun.set(open.at, now);
    },

    /**
     * Starts the story at a question afresh, for a story card the person asked for on its own
     * card: what's told next is a new story, and one told there before stays as it was kept.
     */
    restart: (tabId: number, title: string, question: string): void => {
      const at = placeOf(tabId, title, question);
      told.delete(at);
      begun.delete(at);
    },

    /**
     * "Don't ask me for stories again": kept as a setting, and the card closed as `type` closes it,
     * as what they'd said on it is still theirs. Where it can't be kept, the card stays as it was,
     * and says it'll ask again.
     */
    turnOff: async (steps: Steps | undefined, where: Where | undefined): Promise<void> => {
      const now = shown();
      if (now === undefined) return;
      try {
        await turnOffKind?.('a-time-when');
      } catch (error) {
        logger.error('Panel: “Don’t ask me for stories again” wasn’t kept', error);
        say(now.at, { id: now.story.id, what: 'still-asked' });
        return;
      }
      // The card it was said on, whatever the panel has moved on to meanwhile.
      if (steps === undefined) closeAt(now.at, '');
      else await tell(steps, where, undefined, now);
    },
  };
}
