import type { UsageApplication } from '../../ai/usage-log';
import type { BankEntry } from '../../bank/entry';
import { isNeverGuessed } from '../../engine/classify';
import type { Step } from '../../engine/plan';
import type { Profile } from '../../profiles/profile';
import { byFit, fitOf } from '../../questions/best-fit';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import { whatToAsk, type Asking } from '../../questions/missing';
import { fitting, STORY_THEMES, themeOf } from '../../questions/themes';
import { pageOf } from '../../tracker/records-repository';
import { isChanged, kindOfQuestion, type NewDraftChange } from '../../writing/draft-change';
import { fromResume } from '../../writing/from-resume';
import {
  ENDS,
  toCalibrate,
  voiceLines,
  type Calibrated,
  type Voice,
  type VoiceChoice,
} from '../../writing/voice';
import { twoFit, type Answering, type Told, type Versions } from '../../writing/write';
import { nameOf } from '../stories/story-rows';
import { forThisJob } from './capture';
import { cardsFor } from './cards';
import { sentence } from './how-you-work';
import type { Draft } from './seen';
import { ENDINGS } from './story';
import type { StoryAsking } from './telling';

/*
 * What a question's draft on its own card starts from (`drafting.ts` holds and writes them): the
 * entries that fit the question, a draft from one, and the words and places a held draft is known
 * by.
 */

/** A question's kind: from its wording, or where it doesn't say, from their AI's sort. */
export type KindOf = (question: string) => QuestionKind | undefined;

/**
 * The entries a question's draft can be written from, best fit first (`byFit`), where the bank
 * covers it (`whatToAsk`) with entries that fit it: on a question with a theme, only the stories
 * kept on it (`fitting`). None where its kind isn't known, and none for a sensitive question or a
 * fact.
 */
export function entriesFor(
  question: string,
  entries: readonly BankEntry[],
  asking: Asking,
  kind: QuestionKind | undefined = kindFromWording(question),
): Told[] {
  if (kind === undefined) return [];
  const theirs = forThisJob(entries, asking);
  const covered = whatToAsk(kind, theirs, asking, fitting(question, theirs));
  if (covered.ask !== 'nothing') return [];
  return byFit(
    question,
    covered.entries.filter((entry): entry is Told => entry.shelf !== 'answers'),
    asking.track,
  );
}

/**
 * The story each of an application's questions is written from, by its question, so none is used
 * twice there (SPEC 4.14: "No story is used twice in one application"): the story a question
 * holds, then each story that fits another question and no question there has, to the one it
 * shares most words with (`fitOf`) first, and among those as close, in the form's order and each
 * question's own (`entriesFor`). A question left with none gets none, for the capture card to
 * ask. Only stories count: an entry on another shelf can answer any number of questions.
 */
export function storyEach(
  questions: readonly string[],
  entries: readonly BankEntry[],
  asking: Asking,
  held: ReadonlyMap<string, string>,
  /** The stories their AI said don't answer a question, by the question (SPEC 4.14's fit check). */
  refused: (question: string) => readonly string[] = () => [],
  kindOf: KindOf = kindFromWording,
): Map<string, string> {
  const each = new Map(held);
  const taken = new Set(held.values());
  const offers = questions.flatMap((question, at) =>
    each.has(question)
      ? []
      : entriesFor(question, entries, asking, kindOf(question))
          .filter(({ id, shelf }) => shelf === 'stories' && !refused(question).includes(id))
          .map((story, rank) => ({ question, at, rank, story, fit: fitOf(question, story) })),
  );
  offers.sort((one, other) => other.fit - one.fit || one.at - other.at || one.rank - other.rank);
  for (const { question, story } of offers) {
    if (each.has(question) || taken.has(story.id)) continue;
    each.set(question, story.id);
    taken.add(story.id);
  }
  return each;
}

/** The stories an application's other questions have (`storyEach`): none of them for this one. */
export const takenFrom = (each: ReadonlyMap<string, string>, question: string): string[] =>
  [...each].flatMap(([other, story]) => (other === question ? [] : [story]));

/** The stories a draft from `entry` can swap between, of the entries that fit its question. */
export const storiesOf = (entry: Told, fit: readonly Told[]): Told[] =>
  entry.shelf === 'stories' ? fit.filter(({ shelf }) => shelf === 'stories') : [];

/**
 * The notes on its shelf a draft from a note goes on to where their AI says one doesn't answer its
 * question (SPEC 4.14's fit check), of the entries that fit it. Never swapped between: "Use another
 * story" is for stories (DESIGN 6). None for a draft from a story.
 */
export const notesOf = (entry: Told, fit: readonly Told[]): Told[] =>
  entry.shelf === 'stories' ? [] : fit.filter(({ shelf }) => shelf === entry.shelf);

/**
 * An entry's words as a draft offers them with nothing written: a story's with how it ended after
 * them, where they tapped it on the story card (DESIGN 6), as an interviewer listens for it.
 */
export function ownWords({ shelf, words, taps }: Pick<Told, 'shelf' | 'words' | 'taps'>): string {
  const ended = ENDINGS.find((ending) => taps.includes(ending.words));
  return shelf === 'stories' && words !== '' && ended !== undefined
    ? `${sentence(words)} ${ended.said}`
    : words;
}

/** A question's draft from an entry: waiting to be written, where it will be, else its own words. */
export const fresh = (id: string, entry: Told, writes: boolean): Draft => ({
  id,
  from: { id: entry.id, name: nameOf(entry), shelf: entry.shelf },
  state: writes ? 'waiting' : 'own',
  words: writes ? '' : ownWords(entry),
  broken: [],
});

/** Two versions' trait, and its two ends in the order they're shown. */
export interface Between {
  trait: Calibrated;
  ends: readonly [VoiceChoice, VoiceChoice];
}

/** How each of two versions sounds, as the request asks: the line on how they write for its end. */
export const versionsOf = ({ ends }: Between): Versions => [
  voiceLines({}, ends[0]).join(' '),
  voiceLines({}, ends[1]).join(' '),
];

/** How many cards show two versions to pick from: after that, every draft is one. */
export const TWO_CARDS = 3;

/** Where a card stands on two versions: the trait they differ in, and the end picked. */
interface TwoOnCard {
  between?: Between | undefined;
  picked?: VoiceChoice | undefined;
}

/** A draft of two, once they've picked on its card: the version at the end they picked. */
export const pickedOf = (one: TwoOnCard, draft: Draft): Draft => {
  const trait = one.between?.trait;
  const end = one.picked;
  const version =
    trait === undefined || end === undefined
      ? undefined
      : draft.two?.find((each) => each.end[trait] === end[trait]);
  if (version === undefined) return draft;
  // Two to pick from had no box of theirs: the version picked is the box's words.
  const { two: _two, box: _box, ...rest } = draft;
  return { ...rest, state: 'written', words: version.words, broken: version.broken };
};

/**
 * The two a draft is written as, where its card asks which sounds more like them: the card's
 * own, once it has shown two, else a new pair where fewer than three cards have, and a trait is
 * left to ask about. None where two can't be written (`writesTwo`), once they've picked on the
 * card, or where two short versions can't answer the question. Which end comes first is random,
 * so neither gains by going first.
 */
export const betweenOf = (
  writesTwo: boolean,
  one: TwoOnCard,
  voice: Voice,
  now: Pick<StoryAsking, 'chosen' | 'twoShown'> | undefined,
  answering: Answering,
): Between | undefined => {
  if (!writesTwo || now === undefined || one.picked !== undefined) return undefined;
  if (!twoFit(answering)) return undefined;
  if (one.between !== undefined) return one.between;
  const trait = now.twoShown < TWO_CARDS ? toCalibrate(voice, now.chosen) : undefined;
  if (trait === undefined) return undefined;
  const [low, high] = ENDS[trait];
  return { trait, ends: Math.random() < 0.5 ? [low, high] : [high, low] };
};

/** Where a question was asked: the tab, the application's title there, and the question. */
export const placeOf = (tabId: number, title: string, question: string): string =>
  JSON.stringify([tabId, title, question]);

/** The application at an address, as the usage log keeps it; none where it can't be read. */
export function applicationAt(
  address: string | undefined,
  title: string,
): UsageApplication | undefined {
  if (address === undefined) return undefined;
  try {
    return { address: pageOf(address), title: title.slice(0, 300) };
  } catch {
    return undefined;
  }
}

/** Whether a draft is shown: one of their own words that has none leaves the box empty, as before. */
export const shows = ({ state, words }: Draft) => state !== 'own' || words !== '';

/**
 * The questions of a look a draft may be written for from the resume (DESIGN 6, "Other ways to
 * answer"), by field ID: an open box of several lines, of a kind a resume speaks to, where a line
 * of the resume shares a word with it (`fromResume`). Never one whose field fillfree never guesses
 * (SPEC 2.4), whatever its wording reads as: its own card asks it.
 */
export const resumableIn = (
  steps: readonly Step[],
  profile: Profile | undefined,
  kindOf: KindOf,
): string[] =>
  cardsFor(steps).flatMap(({ id, question, ask }) => {
    const step = steps.find(({ field }) => field.id === id);
    const kind = kindOf(question);
    const open = ask.with === 'words' && ask.lines === 'several';
    return open &&
      step !== undefined &&
      !isNeverGuessed(step.topic) &&
      kind !== undefined &&
      fromResume(question, kind, profile) !== undefined
      ? [id]
      : [];
  });

/** The themes a story is on besides a question's, by name as a line says them ("helping someone"). */
export const coveredBesides = (kinds: readonly string[], question: string): string[] => {
  const own = themeOf(question)?.id;
  return STORY_THEMES.flatMap(({ id, name }) =>
    id !== own && kinds.includes(id) ? [name.charAt(0).toLowerCase() + name.slice(1)] : [],
  );
};

/**
 * The change to keep as they fill in a question's draft (DESIGN 6, "Their changes teach it"),
 * under the profile in use: where their AI wrote the draft, they changed more than its spacing,
 * and its entry isn't private. None for their own words, or a draft filled in as it was written.
 */
export function changeOf(
  {
    question,
    entry,
    draft,
    kind: sorted,
  }: { question: string; entry: Told; draft: Draft; kind?: QuestionKind | undefined },
  filled: string,
  profileId: string | null,
): NewDraftChange | undefined {
  const kind = kindOfQuestion(question, sorted);
  if (kind === undefined || draft.state !== 'written' || entry.private) return undefined;
  if (filled.trim() === '' || !isChanged(draft.words, filled)) return undefined;
  return { profileId, entryId: entry.id, question, ...kind, drafted: draft.words, filled };
}
