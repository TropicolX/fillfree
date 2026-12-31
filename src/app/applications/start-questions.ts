import type { BankEntry } from '../../bank/entry';
import type { Standing, StandingTopic } from '../../bank/standing';
import { numberedOf } from '../../engine/entries';
import { isNeverGuessed, type Topic } from '../../engine/classify';
import { yearsAsked } from '../../engine/years';
import type { Answers } from '../../engine/plan';
import { isSelfIdAnswered, selfIdCardOf } from '../../engine/self-id';
import { withOwn } from '../answers';
import type { QueueItem } from '../../queue/item';
import type { Profile } from '../../profiles/profile';
import { trackOf } from '../../questions/best-fit';
import type { Heard } from '../../questions/heard';
import type { Why } from '../../tracker/record';
import type { QuestionKind } from '../../questions/kind-names';
import { kindFromWording } from '../../questions/kinds';
import type { Missing } from '../../questions/missing';
import {
  beforeStarting,
  wordsOf,
  type Asked,
  type Planned,
  type QuestionSources,
} from '../../queue/questions';
import { CAPTURE_KINDS, captureFor, type CaptureKind } from '../panel/capture';
import { askFor, cardsFor, type Ask } from '../panel/cards';
import { storyEach, takenFrom } from '../panel/drafts';
import { missingIn, oneTapOf } from '../panel/one-tap';
import { tapFacts, wantsOf, type TapFacts } from '../panel/tap-facts';
import type { OneTap } from '../panel/seen';

/*
 * What the queue asks before it starts (SPEC 4.9: "checks the queued applications
 * for questions that the profile and the answer bank can't cover, and asks them all at once").
 * The waiting applications' forms are read from their boards, and what only the person can
 * answer is gathered (`beforeStarting`). A question "answer once" asks is asked on its card, once
 * for every application asking it in whatever words, and its answer saved as "answer once"
 * saves it, for every form after. The rest are asked in the form's own words. After them, what
 * the open questions ask of the person's stories and notes (SPEC 4.14), as the side panel asks it.
 */

/** The "answer once" card for each question fillfree never guesses that has one, self-ID's aside. */
const CARDS: Partial<Record<Topic, StandingTopic>> = {
  'start-date': 'start',
  salary: 'salary',
  relocation: 'moving',
};

/** The order the cards are asked in: "answer once"'s, self-ID last. */
const CARD_ORDER: readonly StandingTopic[] = [
  'start',
  'salary',
  'moving',
  'gender',
  'ethnicity',
  'disability',
  'veteran',
  'orientation',
  'transgender',
  'religion',
  'pronouns',
];

/** The card a never-guessed question is asked on, where one could answer it. */
const cardOf = ({ field, topic }: Asked): StandingTopic | undefined =>
  isNeverGuessed(topic) && isSelfIdAnswered(topic) ? selfIdCardOf(field, topic) : CARDS[topic];

/** A question asked on its "answer once" card, and the waiting applications asking it. */
export interface CardAsked {
  topic: StandingTopic;
  /** The applications asking it, by their IDs, the first added first. */
  from: string[];
}

/** A question asked in a form's own words: what its answer is kept under, and how it's asked. */
export interface OwnAsked extends Asked {
  keptAs: string;
  /** Its choices as buttons or a list, or words in a box, as the side panel's card asks it. */
  ask: Extract<Ask, { with: 'buttons' | 'list' | 'words' }>;
}

/** A piece an entry lacks, asked once for every question it would answer (DESIGN 7). */
export interface PieceAsked {
  /** What's missing, of which entry (`whatToAsk`). */
  missing: Missing;
  /** It as the side panel's one tap question asks it, by what it asks of which entry. */
  oneTap: OneTap;
  /** The question it's asked for, in the first form's words. */
  question: string;
  /** The applications whose question it would answer, by their IDs, in the queue's order. */
  from: string[];
}

/** A capture card asked before the start, once for every application asking it in its words. */
export interface CaptureAsked {
  /** The question, in the first form's words. */
  question: string;
  kind: CaptureKind;
  /** What the question is about, for an answer kept under its words. */
  topic: Topic;
  /**
   * A tap card's questions and what its draft is written from, for how they work, why, about
   * them, an opinion or a skill check. None on a story card.
   */
  tap?: TapFacts;
  /** The applications it's the capture card of, by their IDs, in the queue's order. */
  from: string[];
}

/** What's to be asked before a queue starts. */
export interface StartAsks {
  /** Asked on "answer once" cards, in the order the step asks them. */
  cards: CardAsked[];
  /** Asked in a form's own words, in the order the forms ask them. */
  asked: OwnAsked[];
  /** The pieces their entries lack, in the queue's order. */
  pieces: PieceAsked[];
  /** The capture cards, in the queue's order. */
  captures: CaptureAsked[];
  /**
   * The profile the runs fill from, where it was read: the places a story card asks about, and
   * the names it never asks who someone is.
   */
  profile?: Profile;
  /** Whether an AI is connected to hear a story with, for the story card's check (`Told`). */
  canHear?: true;
}

/** What the person has told fillfree beyond the resume, for what's asked of it (SPEC 4.14). */
export interface Told {
  entries: readonly BankEntry[];
  /** The kinds of question they said not to be asked about again. */
  notAsked: readonly QuestionKind[];
  /**
   * Whether an AI is connected, so a story card can have it hear the story for its check, as the
   * side panel's does. Left out, it's asked without.
   */
  canHear?: boolean;
}

/**
 * How a question is asked in its form's words, where it can be before the run: its answer kept
 * under its words for the runs to fill (`keptAs`), from choices or as words. Not a box to tick,
 * whose answer is never kept, nor a list whose choices only its page has: those are asked as
 * the run comes to them. Nor years in the kind of role, which the run answers from the jobs
 * their AI names, and asks of the person only where it can't.
 */
function ownAsked(each: Asked): OwnAsked | undefined {
  if (each.keptAs === undefined) return undefined;
  if (each.topic === 'years' && yearsAsked(each.field.label)?.of === 'role') return undefined;
  const ask = askFor({ field: each.field, topic: each.topic, by: 'person', why: each.why }, false);
  return ask?.with === 'buttons' || ask?.with === 'list' || ask?.with === 'words'
    ? { ...each, keptAs: each.keptAs, ask }
    : undefined;
}

/**
 * Sorts what only the person can answer onto cards and the rest: each card once, however many
 * forms ask it and in whatever words, with every application asking it. A card asks only where
 * nothing is saved for it (`saved`): a saved answer that won't fit a form's choices leaves that
 * form's question, in its own words, and answering the card would only overwrite it. What
 * they earn now, or when the job they have began, is asked in its own words too: no card asks
 * that. A part of a past job or school is left out: nothing saved before can fill it, so it's
 * asked as its run comes to it.
 */
export function asksOf(
  asked: readonly Asked[],
  waiting: readonly QueueItem[],
  saved: readonly StandingTopic[],
): Pick<StartAsks, 'cards' | 'asked'> {
  const order = new Map(waiting.map(({ id }, index) => [id, index]));
  const cards = new Map<StandingTopic, Set<string>>();
  const rest: OwnAsked[] = [];
  for (const each of asked) {
    if (numberedOf(each.field) !== undefined) continue;
    const card = each.why === 'never-guessed' && !each.isPast ? cardOf(each) : undefined;
    const topic = card !== undefined && !saved.includes(card) ? card : undefined;
    if (topic === undefined) {
      const own = ownAsked(each);
      if (own !== undefined) rest.push(own);
      continue;
    }
    const from = cards.get(topic) ?? new Set();
    for (const id of each.from) from.add(id);
    cards.set(topic, from);
  }
  const byQueue = (one: string, other: string) =>
    (order.get(one) ?? Infinity) - (order.get(other) ?? Infinity);
  return {
    cards: CARD_ORDER.filter((topic) => cards.has(topic)).map((topic) => ({
      topic,
      from: [...(cards.get(topic) ?? [])].sort(byQueue),
    })),
    asked: rest,
  };
}

/** What a piece asks, so it's asked once: of an entry, or of two whose figures disagree. */
function pieceOf(missing: Missing): string {
  switch (missing.piece) {
    case 'where':
      return JSON.stringify(['where', missing.entry.id]);
    case 'fact':
      return JSON.stringify(['fact', missing.entry.id, missing.fact.id]);
    case 'which': {
      const { first, second } = missing.disagreement;
      return JSON.stringify([
        'which',
        first.entryId,
        first.fact.id,
        second.entryId,
        second.fact.id,
      ]);
    }
  }
}

/** Adds an application to what's asked under `key`, or asks it for the first time. */
function addTo<Each extends { from: string[] }>(
  asks: Map<string, Each>,
  key: string,
  id: string,
  first: () => Each,
) {
  const known = asks.get(key);
  if (known === undefined) asks.set(key, first());
  else if (!known.from.includes(id)) known.from.push(id);
}

/**
 * What the waiting applications' open questions ask of the person's stories and notes (SPEC
 * 4.14), each as the side panel asks it of an application (`missingIn`, `captureFor`): a piece an
 * entry lacks, once for every question it would answer, as it's kept on the entry; and the capture
 * card, one an application at most and only for a question the form requires, once for every
 * application asking it in the same words, but a why, which is each application's own. A tap
 * card's questions are as the side panel's, without what their AI would add. Only what the model
 * would write is asked, and only where the wording says its kind: sorting a question by their AI
 * would cost a request before the start.
 */
export function toldAsksOf(
  planned: readonly Planned[],
  waiting: readonly QueueItem[],
  { entries, notAsked }: Told,
  /** The profile the runs fill from: whose entries count, and whose jobs a place is picked from. */
  profile: Profile | undefined,
  /** The day it's read, for the months a skill check gives the resume's span of a skill. */
  today: Date = new Date(),
  /**
   * What drew them to each application's job, by its ID, where they said as they saved it: its
   * why card opens with it, as the side panel's does.
   */
  whys: ReadonlyMap<string, Why> = new Map(),
  /** Every profile they have, where they can be read: a skill check counts months from all. */
  profiles: readonly Profile[] = [],
): Pick<StartAsks, 'pieces' | 'captures'> {
  const profileId = profile?.id ?? null;
  const jobs = new Map(waiting.map(({ id, jobId }) => [id, jobId]));
  const pieces = new Map<string, PieceAsked>();
  const captures = new Map<string, CaptureAsked>();
  for (const { id, steps } of planned) {
    const jobId = jobs.get(id);
    const asking = {
      profileId,
      ...(jobId === undefined ? {} : { jobId }),
      ...(profile === undefined ? {} : { track: trackOf(profile) }),
    };
    const open = steps.filter(({ by }) => by === 'model');
    const cards = cardsFor(open);
    // The story each question would be written from, so none is used twice in one application.
    const each = storyEach(
      cards.map(({ question }) => question),
      entries,
      asking,
      new Map(),
    );
    const taken = (question: string) => takenFrom(each, question);
    for (const { card, missing } of missingIn(cards, entries, asking, taken, kindFromWording)) {
      const key = pieceOf(missing);
      const oneTap = oneTapOf(key, missing, profile, false);
      if (oneTap === undefined) continue;
      addTo(pieces, key, id, () => ({ missing, oneTap, question: card.question, from: [id] }));
    }
    // Only a question the form requires gets a capture, as on the side panel: an optional box is
    // theirs to leave, and takes no application's one card from a required question after it.
    const required = cards.filter(({ id }) =>
      open.some(({ field }) => field.id === id && field.required),
    );
    const capture = captureFor(required, entries, asking, notAsked, CAPTURE_KINDS, taken);
    if (capture === undefined) continue;
    const { question, kind } = capture;
    const topic = open.find(({ field }) => field.id === capture.id)?.topic ?? 'question';
    const tap =
      kind === 'a-time-when'
        ? undefined
        : tapFacts(question, kind, {
            profile,
            profiles,
            entries,
            wants: wantsOf(entries, profile),
            today,
            why: whys.get(id),
          });
    // A skill check that names no skill has no card, as on the side panel (`tapFacts`).
    if (kind === 'skill-check' && tap === undefined) continue;
    // A why is asked of each company, and answers no other job: never one card for two.
    const key = kind === 'why' ? `why|${id}` : `${kind}|${wordsOf(question)}`;
    addTo(captures, key, id, () => ({
      question,
      kind,
      topic,
      ...(tap === undefined ? {} : { tap }),
      from: [id],
    }));
  }
  return { pieces: [...pieces.values()], captures: [...captures.values()] };
}

/**
 * A read kept for the page, by address. One that gave nothing, or failed, is tried again where
 * `again` says so: a form's board may answer the next time.
 */
function keptByAddress<T>(read: (address: string) => Promise<T | undefined>, again: boolean) {
  const kept = new Map<string, Promise<T | undefined>>();
  return (address: string) => {
    const known = kept.get(address);
    if (known !== undefined) return known;
    const reading = read(address).then(
      (found) => {
        if (found === undefined && again) kept.delete(address);
        return found;
      },
      () => {
        kept.delete(address);
        return undefined;
      },
    );
    kept.set(address, reading);
    return reading;
  };
}

/**
 * Reads what the waiting applications will ask, again at each call, as answers are saved
 * between. What the person has told fillfree is read once a call, for every job. Each job's form,
 * and where it's posted, are asked of its board once for the page: neither changes while it's
 * open, and each answer reads the questions again. A form that couldn't be read
 * is tried again the next time; a job whose board doesn't say where it's posted isn't asked
 * again.
 */
export function startQuestions({
  formOf,
  answers,
  whereIs,
  saved,
  heardOf,
  told,
  whyOf,
}: {
  /** A job's form, read from its board where the board gives it (`questionsOf`). */
  formOf: QuestionSources['formOf'];
  /** What the person has told fillfree, as the queue's runs fill with it (`answersWithKept`). */
  answers: () => Promise<Answers>;
  /** Where the job at an address is posted, from its board (`whereIsJob`). */
  whereIs: (address: string) => Promise<readonly string[] | undefined>;
  /** The answers saved on "answer once", read again at each call. */
  saved: () => Promise<readonly Standing[]>;
  /**
   * Where fillfree found a queued application's job, as its run says it (`heardOn`), so a
   * question the run answers itself isn't asked first.
   */
  heardOf?: (item: QueueItem) => Promise<Heard | undefined>;
  /**
   * What they've told fillfree beyond the resume, read again at each call: left out, or where it
   * can't be read, no open question is asked before the start.
   */
  told?: () => Promise<Told>;
  /**
   * What drew them to a queued application's job, where they said as they saved it (SPEC
   * 4.14's why). Left out, failing or none, its why card asks it afresh.
   */
  whyOf?: (item: QueueItem) => Promise<Why | undefined>;
}) {
  const formOnce = keptByAddress(formOf, true);
  /** What drew them to each waiting application's job, by its ID, where it's known. */
  const whysOf = async (waiting: readonly QueueItem[]): Promise<ReadonlyMap<string, Why>> => {
    const found = await Promise.all(
      waiting.map(async (item) => {
        const why = await whyOf?.(item).catch(() => undefined);
        return why === undefined ? [] : [[item.id, why] as const];
      }),
    );
    return new Map(found.flat());
  };
  const placeOnce = keptByAddress(whereIs, false);
  return async (waiting: readonly QueueItem[]): Promise<StartAsks> => {
    const known = answers();
    const answersFor = async (item: QueueItem): Promise<Answers> => {
      const [told, jobIn, heard] = await Promise.all([
        known,
        placeOnce(item.address),
        heardOf?.(item).catch(() => undefined),
      ]);
      // What they answered for it alone is filled first, as its run fills it (`withOwn`).
      return {
        ...withOwn(told, item.answers),
        ...(jobIn === undefined ? {} : { jobIn }),
        ...(heard === undefined ? {} : { heard }),
      };
    };
    const [{ asked, planned }, topics, theirs, read, whys] = await Promise.all([
      beforeStarting(waiting, { formOf: formOnce, answersFor }),
      saved().then(
        (each) => each.map(({ topic }) => topic),
        () => [],
      ),
      told?.().catch(() => undefined),
      known.catch(() => undefined),
      whysOf(waiting),
    ]);
    const profile = read?.profile;
    return {
      ...asksOf(asked, waiting, topics),
      ...(theirs === undefined
        ? { pieces: [], captures: [] }
        : toldAsksOf(planned, waiting, theirs, profile, read?.today, whys, read?.profiles)),
      ...(profile === undefined ? {} : { profile }),
      ...(theirs?.canHear === true ? { canHear: true as const } : {}),
    };
  };
}
