import type { Standing, StandingTopic } from '../../bank/standing';
import { entryOf } from '../../engine/entries';
import type { Topic } from '../../engine/classify';
import type { Answers } from '../../engine/plan';
import type { QueueItem } from '../../queue/item';
import type { Heard } from '../../questions/heard';
import { beforeStarting, type Asked, type QuestionSources } from '../../queue/questions';
import { askFor, type Ask } from '../panel/cards';

/*
 * What the queue asks before it starts (SPEC 4.9: "checks the queued applications
 * for questions that the profile and the answer bank can't cover, and asks them all at once").
 * The waiting applications' forms are read from their boards, and what only the person can
 * answer is gathered (`beforeStarting`). A question "answer once" asks is asked on its card, once
 * for every application asking it in whatever words, and its answer saved as "answer once"
 * saves it, for every form after. The rest are asked in the form's own words.
 */

/** The "answer once" card for each question fillfree never guesses that has one. */
const CARDS: Partial<Record<Topic, StandingTopic>> = {
  'start-date': 'start',
  salary: 'salary',
  relocation: 'moving',
  gender: 'gender',
  disability: 'disability',
  'veteran-status': 'veteran',
};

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

/** What's to be asked before a queue starts. */
export interface StartAsks {
  /** Asked on "answer once" cards, in the order the step asks them. */
  cards: CardAsked[];
  /** Asked in a form's own words, in the order the forms ask them. */
  asked: OwnAsked[];
}

/**
 * How a question is asked in its form's words, where it can be before the run: its answer kept
 * under its words for the runs to fill (`keptAs`), from choices or as words. Not a box to tick,
 * whose answer is never kept, nor a list whose choices only its page has: those are asked as
 * the run comes to them.
 */
function ownAsked(each: Asked): OwnAsked | undefined {
  if (each.keptAs === undefined) return undefined;
  const ask = askFor({ field: each.field, topic: each.topic, by: 'person', why: each.why }, false);
  return ask?.with === 'buttons' || ask?.with === 'list' || ask?.with === 'words'
    ? { ...each, keptAs: each.keptAs, ask }
    : undefined;
}

/**
 * Sorts what only the person can answer onto cards and the rest: each card once, however many
 * forms ask it and in whatever words, with every application asking it. A card asks only where
 * nothing is saved for it (`saved`): a saved answer that won't fit a form's choices leaves that
 * form's question, in its own words, and answering the card would only overwrite it. A part of
 * a past job or school is left out: nothing saved before can fill it, so it's asked as its run
 * comes to it.
 */
export function asksOf(
  asked: readonly Asked[],
  waiting: readonly QueueItem[],
  saved: readonly StandingTopic[],
): StartAsks {
  const order = new Map(waiting.map(({ id }, index) => [id, index]));
  const cards = new Map<StandingTopic, Set<string>>();
  const rest: OwnAsked[] = [];
  for (const each of asked) {
    if (entryOf(each.field) !== undefined) continue;
    const card = each.why === 'never-guessed' ? CARDS[each.topic] : undefined;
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
    cards: Object.values(CARDS)
      .filter((topic) => cards.has(topic))
      .map((topic) => ({ topic, from: [...(cards.get(topic) ?? [])].sort(byQueue) })),
    asked: rest,
  };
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
}: {
  /** A job's form, read from its board where the board gives it (`questionsOf`). */
  formOf: QuestionSources['formOf'];
  /** What the person has told fillfree, as the queue's runs fill with it (`queueAnswersOf`). */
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
}) {
  const formOnce = keptByAddress(formOf, true);
  const placeOnce = keptByAddress(whereIs, false);
  return async (waiting: readonly QueueItem[]): Promise<StartAsks> => {
    const known = answers();
    const answersFor = async (item: QueueItem): Promise<Answers> => {
      const [told, jobIn, heard] = await Promise.all([
        known,
        placeOnce(item.address),
        heardOf?.(item).catch(() => undefined),
      ]);
      return {
        ...told,
        ...(jobIn === undefined ? {} : { jobIn }),
        ...(heard === undefined ? {} : { heard }),
      };
    };
    const [{ asked }, topics] = await Promise.all([
      beforeStarting(waiting, { formOf: formOnce, answersFor }),
      saved().then(
        (each) => each.map(({ topic }) => topic),
        () => [],
      ),
    ]);
    return asksOf(asked, waiting, topics);
  };
}
