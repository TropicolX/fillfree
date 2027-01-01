import type { StoryFields } from '../../bank/entry';
import { labelOf } from '../../bank/label';
import { knownOf, newFacts } from '../../bank/new-facts';
import { isNeverGuessed } from '../../engine/classify';
import { stepsLeft } from '../../engine/run';
import type { Desk } from './desk';
import type { PanelServices, Seen } from './seen';

/** The most facts one offer shows, and so keeps: DESIGN 6's three. */
const MOST_SHOWN = 3;

/** How their words came: typed into a card, or a draft fillfree gave them that they changed. */
export type Typed = 'typed' | 'edited-draft';

/**
 * One story of the facts an offer showed, as "Keep it" keeps it: each fact confirmed, as they
 * saw each one; its words the facts as sentences; its label the first, cut at a word to fit.
 */
export function storyOf(facts: readonly string[], source: Typed): StoryFields {
  const [first = ''] = facts;
  return {
    label: labelOf(first),
    words: facts.map((fact) => `${fact}.`).join(' '),
    where: null,
    taps: [],
    facts: facts.map((text, at) => ({ id: `fact-${String(at + 1)}`, text, confirmed: true })),
    questionKinds: [],
    source,
  };
}

/**
 * "Keep this as a story?" in the side panel (SPEC 4.14's passive capture; DESIGN 6): once an
 * answer of theirs went in, the new facts in what they typed (`newFacts`), offered to keep as one
 * story. Facts they said no to aren't offered again while the panel is open.
 */
export function offering(
  desk: Pick<Desk, 'seen' | 'show' | 'held'>,
  stories: PanelServices['stories'],
) {
  const dropped = new Set<string>();

  /** What fillfree knows of them now, as `newFacts` compares against it. */
  const knownNow = async (read: NonNullable<typeof stories>): Promise<string[]> =>
    knownOf(
      desk.held?.profile,
      await read.asking().then(
        ({ entries }) => entries,
        () => [],
      ),
    );

  return {
    /**
     * A card's answer (`put`), given where the panel showed `asked`, with what's new in their
     * words offered once it went in. Never for a question fillfree never guesses, whose answer is
     * theirs alone, nor for a choice, nor for the story card's question once it kept a story of
     * its own. What fillfree knows is read before the answer goes in, and only where their words
     * may hold a fact: the answer is kept in the bank as it goes, and would otherwise be known
     * already. An offer kept leaves with this answer; one left unanswered
     * stays, unless this answer brings its own.
     */
    answer: async (
      asked: Seen,
      id: string,
      typed: string | undefined,
      source: Typed,
      put: () => Promise<void>,
    ): Promise<void> => {
      if (stories === undefined || asked.is !== 'application') {
        await put();
        return;
      }
      const step =
        asked.changing?.step.field.id === id
          ? asked.changing.step
          : asked.steps.find(({ field }) => field.id === id);
      const theirs =
        step !== undefined &&
        typed !== undefined &&
        !isNeverGuessed(step.topic) &&
        !(asked.story?.id === id && asked.story.told !== '') &&
        newFacts(typed, []).length > 0;
      const known = theirs ? await knownNow(stories) : [];
      await put();
      const now = desk.seen();
      // Went in: no longer asked, and nothing said of it going wrong. One that's in and wasn't
      // kept went in too.
      if (
        now === asked ||
        now.is !== 'application' ||
        now.tabId !== asked.tabId ||
        now.title !== asked.title ||
        (now.said?.id === id && now.said.what !== 'unkept') ||
        stepsLeft(now.steps).some(({ field }) => field.id === id)
      ) {
        return;
      }
      const facts = theirs
        ? newFacts(typed, known)
            .filter((fact) => !dropped.has(fact))
            .slice(0, MOST_SHOWN)
        : [];
      if (facts.length > 0) {
        desk.show({ ...now, storyOffer: { facts, source, state: 'offered' } });
      } else if (now.storyOffer?.state === 'kept') {
        desk.show({ ...now, storyOffer: null });
      }
    },

    /**
     * "Keep it": one story of what the offer shows, once, however often it's pressed: it's shown
     * as being kept before the bank is written to, and a press meanwhile does nothing.
     */
    keep: async (): Promise<void> => {
      const now = desk.seen();
      if (stories === undefined || now.is !== 'application') return;
      const offer = now.storyOffer;
      if (offer === null || offer.state === 'kept' || offer.state === 'keeping') return;
      desk.show({ ...now, storyOffer: { ...offer, state: 'keeping' } });
      const kept = await stories.keep(storyOf(offer.facts, offer.source)).then(
        () => true,
        () => false,
      );
      // Said where the same offer is still shown: a later answer's may have taken its place.
      const after = desk.seen();
      if (after.is !== 'application' || after.storyOffer?.facts !== offer.facts) return;
      desk.show({ ...after, storyOffer: { ...after.storyOffer, state: kept ? 'kept' : 'failed' } });
    },

    /** "No thanks": the offer closed, and its facts not offered again while the panel is open. */
    drop: (): void => {
      const now = desk.seen();
      if (now.is !== 'application' || now.storyOffer === null) return;
      if (now.storyOffer.state === 'keeping') return;
      for (const fact of now.storyOffer.facts) dropped.add(fact);
      desk.show({ ...now, storyOffer: null });
    },
  };
}
