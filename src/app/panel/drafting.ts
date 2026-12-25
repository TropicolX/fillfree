import type { UsageApplication } from '../../ai/usage-log';
import type { BankEntry } from '../../bank/entry';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import type { Asking } from '../../questions/missing';
import { examplesFor } from '../../writing/draft-change';
import { taughtBy, type NotQuite, type Rewritten } from '../../writing/not-quite';
import { voiceLines, type VoiceChoice } from '../../writing/voice';
import type { Checked } from '../../writing/checked';
import { isFromResume } from '../../writing/from-resume';
import { isFromTaps } from '../../writing/from-taps';
import {
  fromProfile,
  typedOnCard,
  type Answering,
  type FromProfile,
  type Told,
} from '../../writing/write';
import type { Card } from './cards';
import type { Desk } from './desk';
import {
  applicationAt,
  betweenOf,
  changeOf,
  coveredBesides,
  entriesFor,
  fresh,
  type KindOf,
  notesOf,
  ownWords,
  pickedOf,
  placeOf,
  shows,
  storiesOf,
  storyEach,
  takenFrom,
  versionsOf,
  type Between,
} from './drafts';
import type { Draft, PanelServices, Version } from './seen';
import type { StoryAsking } from './telling';
import { voicing } from './voice-now';

/*
 * The draft on a question's own card (SPEC 4.14, "Ask only what's missing"; DESIGN 6, "A draft on
 * the question's card"): a question the bank covers is answered from one entry, the best fit, and
 * the draft is held for the panel's life by where it was asked, so nothing is written twice.
 */

/** At most this many entries are written from on a question their AI says one doesn't answer. */
const MOST_TRIED = 2;

/**
 * Whether a draft was asked for with a press on its question's card, from the resume or from what
 * they tapped: its entry isn't in the bank, and one that doesn't come leaves the box as it was.
 */
const isPressed = (entry: Pick<Told, 'id'>): boolean => isFromResume(entry) || isFromTaps(entry);

/** What a request gives where their AI says the story doesn't answer the question. */
const NOT_AN_ANSWER = 'not an answer';
const notAnAnswer = (checked: Checked) => !checked.ok && checked.why === 'not an answer to it';

/** A question's draft as it's held: what its card shows, and what writing it takes. */
interface Held {
  draft: Draft;
  /**
   * Whether their AI wrote at the application when it was made: a look where that's changed, as
   * their AI is held or let go where an employer asks for no AI (SPEC 2.4), makes it again.
   */
  withAi: boolean;
  tabId: number;
  title: string;
  question: string;
  /** Its kind: its wording's, or their AI's where it sorted it (`kindOf`). */
  kind: QuestionKind | undefined;
  entry: Told;
  /**
   * The ready stories that fit the question, best first, for "Use another story" (DESIGN 6,
   * "Another story"): none where the draft is from another shelf.
   */
  stories: readonly Told[];
  /**
   * The notes on its shelf that fit the question, best first, where the draft is from a note: the
   * next is written from where their AI says one doesn't answer it (`notesOf`). None from a story.
   */
  notes: readonly Told[];
  /** Each story swapped from, by its entry: its draft as they left it, their changes too. */
  left: Map<string, Draft>;
  /** Whether a request on the question has failed or been given up: no more are made there. */
  gaveUp: boolean;
  /**
   * The stories known to answer the question, which no request there asks about again: the one
   * told for it on its story card, and each their AI has written there, as for "Not quite me".
   */
  answers: Set<string>;
  /**
   * Where the card has shown two versions to pick from (DESIGN 6, "Two versions…"): the trait they
   * differ in and its ends, in the order shown, so a story swapped to before a pick is written the
   * same way and the card is counted once.
   */
  between?: Between;
  /** The end they picked: from then on, the card has one draft a story. */
  picked?: VoiceChoice;
  application: UsageApplication | undefined;
  /** Lets the request go, while one is on its way. */
  stop?: AbortController;
  /**
   * The ID of the change its last fill kept, once kept: filling the card in again replaces it, so
   * a card keeps one change at most, of what's in the form now.
   */
  kept?: Promise<string | undefined>;
  /** The reason given with "Not quite me" on the card (DESIGN 6): it takes no more after one. */
  reason?: NotQuite;
  /** What they found wrong with the last draft, where it's to be written again for it. */
  again?: Rewritten;
}

/**
 * The drafts on the questions' own cards in the side panel, and writing them. `read` reads the
 * answer bank as it is now, with their choices of how fillfree writes as them, or nothing where
 * it can't be read.
 */
export function drafting(
  desk: Pick<Desk, 'seen' | 'show' | 'held' | 'lookNow'>,
  read: () => Promise<Pick<StoryAsking, 'entries' | 'chosen' | 'polish' | 'twoShown'> | undefined>,
  {
    write,
    two,
    changes,
    reasons,
    records,
  }: Pick<PanelServices, 'write' | 'two' | 'changes' | 'reasons' | 'records'>,
) {
  const held = new Map<string, Held>();
  // The stories and notes their AI said don't answer a question, by where it was asked (SPEC
  // 4.14's fit check): none is tried there again.
  const refused = new Map<string, Set<string>>();
  const refusedAt = (tabId: number, title: string) => (question: string) => [
    ...(refused.get(placeOf(tabId, title, question)) ?? []),
  ];
  // Each held draft by its card, as the last look found it: where its question was asked.
  const byCard = new Map<string, string>();
  // What the last look at each application found: its address, whether an AI writes, their jobs.
  const looks = new Map<string, { address: string | undefined; canWrite: boolean } & FromProfile>();

  /** Whether a question's draft is written now: there's an AI, and no request there gave up. */
  const writes = (one: Pick<Held, 'tabId' | 'title' | 'gaveUp'>): boolean =>
    !one.gaveUp &&
    write !== undefined &&
    looks.get(JSON.stringify([one.tabId, one.title]))?.canWrite === true;

  /**
   * The draft a story gives a question: as they left it, where they swapped from it, or new. One of
   * two left before they picked on the card is the version at the end they picked.
   */
  const draftOf = (one: Held, story: Told): Draft => {
    const left = one.left.get(story.id);
    return {
      ...(left === undefined ? fresh(one.draft.id, story, writes(one)) : pickedOf(one, left)),
      id: one.draft.id,
    };
  };

  /**
   * What their AI writes for a draft, as code takes it: one draft, or two versions to pick from
   * where the card asks; none where the request fails or code takes nothing.
   */
  const written = async (
    one: Held,
    answering: Answering,
    between: Between | undefined,
    asked: { signal: AbortSignal; application?: UsageApplication },
  ): Promise<Draft | typeof NOT_AN_ANSWER | undefined> => {
    if (between !== undefined && two !== undefined) {
      const pair = await two.write(answering, versionsOf(between), asked).catch(() => undefined);
      if (pair?.every(notAnAnswer) === true) return NOT_AN_ANSWER;
      return pair === undefined ? undefined : twoOf(one, between, pair);
    }
    const checked = await write?.(answering, asked).catch(() => undefined);
    if (checked !== undefined && notAnAnswer(checked)) return NOT_AN_ANSWER;
    return checked?.ok === true
      ? { ...one.draft, state: 'written', words: checked.words, broken: checked.broken }
      : undefined;
  };

  /**
   * The draft two versions give, as code took them: both to pick from, with the card counted the
   * first time it shows two; the one, where code took only one, as there's no choice; or none.
   */
  const twoOf = (
    one: Held,
    between: Between,
    [first, second]: readonly [Checked, Checked],
  ): Draft | undefined => {
    const taken: Version[] = [];
    if (first.ok) taken.push({ words: first.words, broken: first.broken, end: between.ends[0] });
    if (second.ok) taken.push({ words: second.words, broken: second.broken, end: between.ends[1] });
    const [taken1, taken2] = taken;
    if (taken1 === undefined) return undefined;
    if (taken2 === undefined) {
      return { ...one.draft, state: 'written', words: taken1.words, broken: taken1.broken };
    }
    if (one.between === undefined) two?.shown().catch(() => undefined);
    one.between = between;
    return { ...one.draft, state: 'two', words: '', broken: [], two: [taken1, taken2] };
  };

  /** The drafts held on the other questions of an application, where `one` is. */
  const besides = (one: Pick<Held, 'tabId' | 'title' | 'question'>): Held[] =>
    [...held.values()].filter(
      (other) =>
        other.tabId === one.tabId && other.title === one.title && other.question !== one.question,
    );

  /** The stories held on an application's questions, by question: each that a draft is from. */
  const storiesHeld = ({ tabId, title }: { tabId: number; title: string }): Map<string, string> =>
    new Map(
      [...held.values()].flatMap((one) =>
        one.tabId === tabId && one.title === title && one.entry.shelf === 'stories'
          ? [[one.question, one.entry.id] as const]
          : [],
      ),
    );

  /** The questions of a look that are drafted on their cards: a box of several lines for words. */
  const drafted = (cards: readonly Card[], telling?: string): string[] =>
    cards.flatMap(({ id, question, ask }) =>
      ask.with === 'words' && ask.lines === 'several' && id !== telling ? [question] : [],
    );

  /**
   * The story a swap goes to: the next with a draft to show, and after the last, the first, never
   * one another question of the application is written from now (SPEC 4.14, no story twice).
   */
  const nextOf = (one: Held): Told | undefined => {
    const taken = new Set([
      ...besides(one).map(({ entry }) => entry.id),
      ...refusedAt(one.tabId, one.title)(one.question),
    ]);
    const at = one.stories.findIndex(({ id }) => id === one.entry.id);
    return [...one.stories.slice(at + 1), ...one.stories.slice(0, Math.max(at, 0))].find(
      (story) => !taken.has(story.id) && shows(draftOf(one, story)),
    );
  };

  /**
   * A story the question has a draft from, as they left it in a swap, that no other question has
   * now. A swap never leaves one waiting to be written, so their AI wrote it, or it's their own
   * words: either way, it wasn't said not to answer the question.
   */
  const leftOn = (one: Held): Told | undefined => {
    const taken = new Set(besides(one).map(({ entry }) => entry.id));
    return one.stories.find(({ id }) => one.left.has(id) && !taken.has(id));
  };

  /** Drops a question's held draft, and takes it off its card where its application is shown. */
  const forget = (one: Held) => {
    held.delete(placeOf(one.tabId, one.title, one.question));
    const seen = desk.seen();
    if (seen.is === 'application' && seen.tabId === one.tabId && seen.title === one.title) {
      desk.show({ ...seen, drafts: seen.drafts.filter(({ id }) => id !== one.draft.id) });
    }
  };

  /**
   * After their AI says a question's story or note doesn't answer it (SPEC 4.14's fit check): the
   * next that may, written as the card shows it, up to `MOST_TRIED` said not to on a question.
   * Past that, back to a story the question already has a draft from, as they left it. With
   * neither, none of them is used there: its draft goes, and a fresh look offers the capture card
   * on it, where the application has none yet.
   */
  const notAnswered = (one: Held) => {
    const at = placeOf(one.tabId, one.title, one.question);
    const tried = refused.get(at) ?? new Set<string>();
    refused.set(at, tried.add(one.entry.id));
    const nextNote = () =>
      one.notes.find((note) => !tried.has(note.id) && shows(draftOf(one, note)));
    const next = tried.size < MOST_TRIED ? (nextOf(one) ?? nextNote()) : leftOn(one);
    if (next !== undefined) {
      const draft = draftOf(one, next);
      one.entry = next;
      change(one, draft);
      return;
    }
    for (const each of [...one.stories, ...one.notes]) {
      if (!one.left.has(each.id)) tried.add(each.id);
    }
    forget(one);
    void desk.lookNow();
  };

  /**
   * A draft as its card has it: marked where another story fits, as from the best fit or not, and
   * as having had its reason, where the card has, so "Not quite me" doesn't come back on it.
   */
  const marked = (one: Held, { swap: _was, ...draft }: Draft): Draft => ({
    ...draft,
    ...(nextOf(one) === undefined
      ? {}
      : { swap: one.stories[0]?.id === one.entry.id ? 'best' : 'another' }),
    ...(one.reason === undefined || draft.notQuite !== undefined
      ? {}
      : { notQuite: { reason: one.reason, taught: false } }),
  });

  /** The held draft of a card on the application beside the panel now. */
  const shown = (id: string): Held | undefined => {
    const seen = desk.seen();
    if (seen.is !== 'application') return undefined;
    const at = byCard.get(placeOf(seen.tabId, seen.title, id));
    return at === undefined ? undefined : held.get(at);
  };

  const { voiceNow } = voicing(desk, changes);

  /** How their answers to its question opened at other applications: none where unread. */
  const openingsOf = async ({ question, kind, application }: Held): Promise<readonly string[]> =>
    application === undefined || records === undefined
      ? []
      : records.openings(question, application.address, kind).catch(() => []);

  /**
   * Keeps a draft's change, and shows it where its application is still beside the panel. Not one
   * made again since, as their AI was held or let go: what came for it stays off the card.
   */
  const change = (one: Held, changed: Draft) => {
    if (held.get(placeOf(one.tabId, one.title, one.question)) !== one) return;
    const draft = marked(one, changed);
    one.draft = draft;
    const seen = desk.seen();
    if (
      seen.is === 'application' &&
      seen.tabId === one.tabId &&
      seen.title === one.title &&
      seen.drafts.some(({ id }) => id === draft.id)
    ) {
      desk.show({
        ...seen,
        drafts: seen.drafts.flatMap((each) =>
          each.id !== draft.id ? [each] : shows(draft) ? [draft] : [],
        ),
      });
    }
  };

  return {
    /**
     * The drafts a look shows: for each open question the bank covers, its draft as it's held, or
     * a new one from the best fit. With an AI, it waits to be written until its card shows;
     * without one, it's the entry's own words, and an entry of taps alone gives none. The story
     * card's question (`telling`, by its card) starts none: it's drafted from the story told there,
     * as the card closes (`payoff`). A question's kind is `kindOf`'s: a question their AI sorted
     * is drafted as one sorted from its wording is.
     */
    draftsOf: (
      where: { tabId: number; title: string; address?: string | undefined },
      cards: readonly Card[],
      entries: readonly BankEntry[],
      asking: Asking & FromProfile,
      canWrite: boolean,
      telling?: string,
      kindOf: KindOf = kindFromWording,
    ): Draft[] => {
      const look = { address: where.address, canWrite, ...fromProfile(asking) };
      looks.set(JSON.stringify([where.tabId, where.title]), look);
      const withAi = canWrite && write !== undefined;
      // Where their AI was held or let go here since (SPEC 2.4), the application's drafts are made
      // again as it is now, a request on its way let go: none keeps what came before.
      for (const [at, one] of held) {
        if (one.tabId === where.tabId && one.title === where.title && one.withAi !== withAi) {
          one.stop?.abort();
          held.delete(at);
        }
      }
      // The story card's question is drafted from the story told there, so takes none of these.
      const each = storyEach(
        drafted(cards, telling),
        entries,
        asking,
        storiesHeld(where),
        refusedAt(where.tabId, where.title),
        kindOf,
      );
      const ones = cards.flatMap((card): Held[] => {
        if (card.ask.with !== 'words' || card.ask.lines !== 'several') return [];
        const at = placeOf(where.tabId, where.title, card.question);
        byCard.set(placeOf(where.tabId, where.title, card.id), at);
        const known = held.get(at);
        if (known === undefined && card.id === telling) return [];
        const fit = entriesFor(card.question, entries, asking, kindOf(card.question));
        if (known !== undefined) {
          // The stories to swap between are the bank's as it is now: one told or deleted since
          // is in or out. The same question may come back under another field ID, after the page
          // drew it again.
          // A draft they pressed for is never swapped from: it's there as the bank had nothing.
          const pressed = isPressed(known.entry);
          known.stories = pressed ? [] : storiesOf(known.entry, fit);
          known.notes = pressed ? [] : notesOf(known.entry, fit);
          known.draft = { ...known.draft, id: card.id };
          return [known];
        }
        // A story only where it's this question's, never one another question here has, and a
        // note only where their AI hasn't said it doesn't answer it.
        const refusedHere = refusedAt(where.tabId, where.title)(card.question);
        const entry = fit.find(({ id, shelf }) =>
          shelf === 'stories' ? id === each.get(card.question) : !refusedHere.includes(id),
        );
        if (entry === undefined) return [];
        const one: Held = {
          draft: fresh(card.id, entry, withAi),
          withAi,
          tabId: where.tabId,
          title: where.title,
          question: card.question,
          kind: kindOf(card.question),
          entry,
          stories: storiesOf(entry, fit),
          notes: notesOf(entry, fit),
          left: new Map(),
          gaveUp: false,
          answers: new Set(),
          application: applicationAt(where.address, where.title),
        };
        held.set(at, one);
        return [one];
      });
      // Marked once every question has its story, as a swap never goes to another's.
      return ones.flatMap((one) => {
        one.draft = marked(one, one.draft);
        return shows(one.draft) ? [one.draft] : [];
      });
    },

    /**
     * The story card's payoff (DESIGN 6): the question it was told for, drafted from the story just
     * kept, with what else the story covers. It waits to be written as its card shows, where the
     * last look there found an AI to write with, and is the story's own words where it didn't.
     * Where the bank can't be read, or hasn't the story, nothing is held, and the card offers what
     * they told it.
     */
    payoff: async (told: {
      tabId: number;
      title: string;
      question: string;
      cardId: string;
      id: string;
    }): Promise<void> => {
      const at = placeOf(told.tabId, told.title, told.question);
      const now = await read().catch(() => undefined);
      const kept = now?.entries.find(({ id }) => id === told.id);
      if (kept === undefined || kept.shelf === 'answers' || kept.private) return;
      const look = looks.get(JSON.stringify([told.tabId, told.title]));
      const withAi = look?.canWrite === true && write !== undefined;
      const draft: Draft = {
        ...fresh(told.cardId, kept, withAi),
        covers: coveredBesides(kept.questionKinds, told.question),
      };
      // The story just told is the one it's drafted from: the next look finds any others.
      held.set(at, {
        draft,
        withAi,
        tabId: told.tabId,
        title: told.title,
        question: told.question,
        // The story card asks only for a story.
        kind: 'a-time-when',
        entry: kept,
        stories: [kept],
        notes: [],
        left: new Map(),
        gaveUp: false,
        answers: new Set([kept.id]),
        application: applicationAt(look?.address, told.title),
      });
      const seen = desk.seen();
      if (seen.is === 'application' && seen.tabId === told.tabId && seen.title === told.title) {
        desk.show({
          ...seen,
          drafts: [
            ...seen.drafts.filter(({ id }) => id !== told.cardId),
            ...(shows(draft) ? [draft] : []),
          ],
        });
      }
    },

    /**
     * Their answer to a delicate question said again in the card's tone on their AI (SPEC 2.4;
     * DESIGN 6, "A tone for a delicate question"): one request a press, from their words alone,
     * logged against the application the card is at and let go with `signal`, and what comes back
     * as code takes it. Nothing where their AI doesn't write there, or the request fails.
     */
    tone: async (card: Card, words: string, signal: AbortSignal): Promise<Checked | undefined> => {
      const now = desk.seen();
      if (now.is !== 'application' || card.tone === undefined || write === undefined) return;
      const look = looks.get(JSON.stringify([now.tabId, now.title]));
      if (look?.canWrite !== true) return;
      const application = applicationAt(look.address, now.title);
      const answering: Answering = {
        question: card.question,
        entry: typedOnCard(words),
        tone: card.tone,
        ...(card.ask.with === 'words' && card.ask.longest !== undefined
          ? { maxLength: card.ask.longest }
          : {}),
        ...(card.hint === '' ? {} : { hint: card.hint }),
        ...fromProfile(look),
      };
      return write(answering, {
        signal,
        ...(application === undefined ? {} : { application }),
      }).catch(() => undefined);
    },

    /**
     * Writes the draft of a question shown now, where it waits: its one request, logged against
     * the application, from the entry as the bank has it then. What comes back, checked, is the
     * draft; where nothing does, or code doesn't take it, the entry's own words are. An entry made
     * private since the look is never sent (SPEC 4.14), nor one where the bank can't be read then,
     * and one deleted since leaves no draft.
     */
    write: async (id: string): Promise<void> => {
      const one = shown(id);
      const seen = desk.seen();
      if (write === undefined || one?.draft.state !== 'waiting') return;
      const field =
        seen.is === 'application'
          ? seen.steps.find((step) => step.field.id === id)?.field
          : undefined;
      const maxLength = field?.limits.maxLength;
      const hint = field?.hint ?? '';
      const stop = new AbortController();
      one.stop = stop;
      change(one, { ...one.draft, state: 'writing' });
      const now = await read().catch(() => undefined);
      // A line of the resume isn't in the bank, nor what they tapped: it's written from as the
      // press took it.
      const pressed = isPressed(one.entry);
      const kept = pressed ? one.entry : now?.entries.find(({ id }) => id === one.entry.id);
      const entry = kept === undefined || kept.shelf === 'answers' ? undefined : kept;
      if (entry !== undefined) one.entry = entry;
      // How they write, with what they chose of it in Settings over that.
      const { theirs, found } = await voiceNow(now?.entries);
      const again = one.again;
      delete one.again;
      const examples = examplesFor(theirs, one.question, one.kind);
      const openings = await openingsOf(one);
      const sends = entry !== undefined && !entry.private && !stop.signal.aborted;
      const asking: Answering | undefined =
        entry === undefined
          ? undefined
          : {
              question: one.question,
              entry,
              ...(maxLength === undefined ? {} : { maxLength }),
              ...(hint === '' ? {} : { hint }),
              ...(now === undefined ? {} : { polish: now.polish }),
              ...(examples.length === 0 ? {} : { changes: examples }),
              ...(again === undefined ? {} : { found: again }),
              ...(openings.length === 0 ? {} : { openings }),
              ...(one.answers.has(entry.id) ? { answersIt: true } : {}),
              ...fromProfile(looks.get(JSON.stringify([one.tabId, one.title]))),
            };
      // A draft written again for "Not quite me" is never two versions, nor one they pressed for.
      const between =
        !sends || asking === undefined || again !== undefined || pressed
          ? undefined
          : betweenOf(two !== undefined, one, found, now, asking);
      // Where two versions differ in a trait, its line leaves how they write: the two say it.
      const voice = voiceLines(found, now?.chosen, between?.trait);
      const asked = {
        signal: stop.signal,
        ...(one.application === undefined ? {} : { application: one.application }),
      };
      const answering =
        asking === undefined ? undefined : { ...asking, ...(voice.length === 0 ? {} : { voice }) };
      const came =
        sends && answering !== undefined
          ? await written(one, answering, between, asked)
          : undefined;
      // A card stopped meanwhile has its own words after it, whatever came back: a rewrite let go
      // is mended rather than given up.
      const wrote = stop.signal.aborted ? undefined : came;
      delete one.stop;
      // A draft they pressed for that doesn't come leaves the box as it was, saying why (DESIGN 6,
      // "Other ways to answer"): their AI said the line doesn't answer it, or didn't answer, when
      // another press asks again. One let go, as its card is skipped, is as though never asked.
      if (pressed && (wrote === undefined || wrote === NOT_AN_ANSWER)) {
        if (stop.signal.aborted) {
          if (held.get(placeOf(one.tabId, one.title, one.question)) === one) forget(one);
        } else {
          const state = wrote === NOT_AN_ANSWER ? 'unanswered' : 'failed';
          change(one, { ...one.draft, state, words: '', broken: [] });
        }
        return;
      }
      if (wrote === NOT_AN_ANSWER) {
        notAnswered(one);
        return;
      }
      if (wrote !== undefined) one.answers.add(one.entry.id);
      // A request that fails, or is given up, is the question's last: a swap after it offers the
      // next story as they told it (DESIGN 6, "Another story").
      if (wrote === undefined && (sends || stop.signal.aborted)) one.gaveUp = true;
      change(
        one,
        wrote ?? {
          ...one.draft,
          state: 'own',
          // A bank that can't be read now can't say the entry wasn't made private since: it
          // isn't sent, and its words are as the look read them. One deleted
          // since has none.
          words:
            now === undefined ? ownWords(one.entry) : entry === undefined ? '' : ownWords(entry),
          broken: [],
        },
      );
    },

    /**
     * A draft they press for on the card of the question shown now, which has none from the bank,
     * from `entry`: the line of their resume that best answers it (`fromResume`; "Draft from my
     * resume for now", DESIGN 6, "Other ways to answer"), or what they tapped (`fromTaps`; "Write
     * it", DESIGN 6, "Taps on a question's own card"). Its one request is made as its card shows it
     * waiting. Pressed again after one that failed, it asks again. Nothing where their AI doesn't
     * write at the application.
     */
    press: (card: Card, kind: QuestionKind, entry: Told): void => {
      const seen = desk.seen();
      if (seen.is !== 'application' || write === undefined) return;
      const look = looks.get(JSON.stringify([seen.tabId, seen.title]));
      if (look?.canWrite !== true) return;
      const at = placeOf(seen.tabId, seen.title, card.question);
      const known = held.get(at);
      const again = known !== undefined && isPressed(known.entry) && known.draft.state === 'failed';
      if (known !== undefined && shows(known.draft) && !again) return;
      byCard.set(placeOf(seen.tabId, seen.title, card.id), at);
      const one: Held = {
        draft: fresh(card.id, entry, true),
        withAi: true,
        tabId: seen.tabId,
        title: seen.title,
        question: card.question,
        kind,
        entry,
        stories: [],
        notes: [],
        left: new Map(),
        gaveUp: false,
        answers: new Set(),
        application: applicationAt(look.address, seen.title),
      };
      held.set(at, one);
      desk.show({
        ...seen,
        drafts: [...seen.drafts.filter(({ id }) => id !== card.id), one.draft],
      });
    },

    /**
     * "Change what I tapped" (DESIGN 6, "Taps on a question's own card"): the draft written from
     * their taps is dropped, its request let go where it's on its way, for the card to show the
     * taps again.
     */
    untap: (id: string): void => {
      const one = shown(id);
      if (one === undefined || !isFromTaps(one.entry)) return;
      one.stop?.abort();
      forget(one);
    },

    /**
     * A question's draft once its one tap question is answered (DESIGN 6, "One thing first"): from
     * the entry it asked about, as the bank has it now, in its box's place, written once its card
     * shows, or the entry's own words without an AI. `fit` are the ready entries that fit the
     * question, for "Use another story". Its story is held for it, so no other question here takes
     * it. None where the question has a draft to show already.
     */
    follow: (card: Card, kind: QuestionKind | undefined, entry: Told, fit: readonly Told[]) => {
      const seen = desk.seen();
      if (seen.is !== 'application') return;
      const look = looks.get(JSON.stringify([seen.tabId, seen.title]));
      const at = placeOf(seen.tabId, seen.title, card.question);
      const known = held.get(at);
      if (known !== undefined && shows(known.draft)) return;
      const withAi = look?.canWrite === true && write !== undefined;
      byCard.set(placeOf(seen.tabId, seen.title, card.id), at);
      const one: Held = {
        draft: fresh(card.id, entry, withAi),
        withAi,
        tabId: seen.tabId,
        title: seen.title,
        question: card.question,
        kind,
        entry,
        stories: storiesOf(entry, fit),
        notes: notesOf(entry, fit),
        left: new Map(),
        gaveUp: false,
        answers: new Set(),
        application: applicationAt(look?.address, seen.title),
      };
      held.set(at, one);
      one.draft = marked(one, one.draft);
      desk.show({
        ...seen,
        drafts: [
          ...seen.drafts.filter(({ id }) => id !== card.id),
          ...(shows(one.draft) ? [one.draft] : []),
        ],
        oneTaps: seen.oneTaps.filter(({ id }) => id !== card.id),
      });
    },

    /**
     * "Use this one" under one of a card's two versions (DESIGN 6, "Two versions…"): it's the draft,
     * as any written one is, and the end it's at is kept as their choice of its trait. What it
     * taught is said once that's kept, on the draft it was picked on; where it can't be kept, the
     * draft is still theirs. From then on, the card has one draft a story.
     */
    pick: (id: string, at: 0 | 1): void => {
      const one = shown(id);
      const version = one?.draft.state === 'two' ? one.draft.two?.[at] : undefined;
      if (one === undefined || version === undefined) return;
      one.picked = version.end;
      const story = one.entry.id;
      change(one, pickedOf(one, one.draft));
      two?.pick(version.end).then(
        () => {
          if (one.entry.id === story) change(one, { ...one.draft, learned: version.end });
        },
        () => undefined,
      );
    },

    /**
     * "Not quite me" on a draft their AI wrote (DESIGN 6): its one reason, kept as their choice as
     * a pick is, and said once that's kept. "Not true" puts their own words in the box at once,
     * with no request. The rest are written again from the same story once the choice is kept, or
     * can't be, and the request says what they found wrong. A card takes one reason.
     */
    notQuite: async (id: string, reason: NotQuite): Promise<void> => {
      const one = shown(id);
      if (one?.draft.state !== 'written' || one.reason !== undefined) return;
      one.reason = reason;
      const untrue = reason === 'untrue';
      // Nothing untrue stays one press from the form, and a rewrite says so while it waits. What
      // was in the box when they swapped back to it goes too: it's the draft they gave the reason on.
      const { box: _left, ...draft } = one.draft;
      // What's untrue in an answer from taps is in what they tapped or typed: the card shows it
      // again for them to put right.
      if (untrue && isFromTaps(one.entry)) forget(one);
      change(one, {
        ...draft,
        ...(untrue
          ? { state: 'own', words: ownWords(one.entry), broken: [] }
          : { state: 'writing' }),
        notQuite: { reason, taught: false },
      });
      const now = await read().catch(() => undefined);
      const taught = taughtBy(reason, now?.chosen ?? {}, (await voiceNow(now?.entries)).found);
      const keeping =
        'chosen' in taught ? reasons?.choose(taught.chosen) : reasons?.polish(taught.polish);
      const kept = (await keeping?.then(() => true).catch(() => false)) ?? false;
      if (!untrue) one.again = reason;
      change(one, {
        ...one.draft,
        ...(untrue ? {} : { state: 'waiting' }),
        notQuite: { reason, taught: kept },
      });
    },

    /**
     * "Use another story" (DESIGN 6, "Another story"): the draft of a question shown now, from the
     * next ready story that fits it, after the last the first. The story swapped from keeps its
     * draft and what's in the box as they left it (`words`), so swapping back finds both and asks
     * nothing; one not yet written waits to be, its one request on the question. Not while one is
     * being written.
     */
    swap: (id: string, words: string): void => {
      const one = shown(id);
      const busy = one?.draft.state === 'waiting' || one?.draft.state === 'writing';
      if (one === undefined || busy) return;
      const next = nextOf(one);
      if (next === undefined) return;
      one.left.set(one.entry.id, { ...one.draft, box: words });
      const draft = draftOf(one, next);
      one.entry = next;
      change(one, draft);
      // The story left is free for the other questions here, and the one taken isn't.
      for (const other of besides(one)) change(other, other.draft);
    },

    /**
     * What each of an application's questions isn't written from, as the look about to be shown
     * will draft them, for its capture card: the stories the other questions have (`storyEach`),
     * and the stories and notes their AI said don't answer it.
     */
    notFor: (
      where: { tabId: number; title: string },
      cards: readonly Card[],
      entries: readonly BankEntry[],
      asking: Asking,
      kindOf: KindOf = kindFromWording,
    ): ((question: string) => string[]) => {
      const refusedHere = refusedAt(where.tabId, where.title);
      const each = storyEach(
        drafted(cards),
        entries,
        asking,
        storiesHeld(where),
        refusedHere,
        kindOf,
      );
      return (question) => [...takenFrom(each, question), ...refusedHere(question)];
    },

    /**
     * A question's draft filled in, as they left it (DESIGN 6, "Their changes teach it"): where
     * their AI wrote it and they changed it, the change is kept, under the profile in use, for
     * how they write and as an example for questions like it. Filled in again, after going back,
     * the card's last change is dropped first, so one change counts once. Each fill waits for the
     * last to settle, and keeping never holds up the fill. What they filled in is kept in its
     * application's record too (SPEC 4.11), so a draft at another application opens otherwise,
     * and the entry it was written from notes that application as one that used it (SPEC 4.14):
     * not one they pressed for, whose entry isn't the bank's, nor where nothing was filled in.
     */
    filled: (id: string, words: string): void => {
      const one = shown(id);
      if (one === undefined) return;
      if (one.application !== undefined) {
        const from = isPressed(one.entry) || words.trim() === '' ? undefined : one.entry.id;
        records
          ?.keep(one.application, { question: one.question, answer: words }, from)
          .catch(() => undefined);
      }
      if (changes === undefined) return;
      const change = changeOf(one, words, desk.held?.profile?.id ?? null);
      const before = one.kept;
      one.kept = (async () => {
        const last = await before;
        if (last !== undefined) await changes.drop(last);
        return change === undefined ? undefined : (await changes.keep(change)).id;
      })().catch(() => undefined);
    },

    /**
     * Lets the request for a question's draft go, where one is on its way, as its card is skipped:
     * the entry's own words are its draft after it, and it isn't written again.
     */
    stop: (id: string): void => {
      shown(id)?.stop?.abort();
    },
  };
}
