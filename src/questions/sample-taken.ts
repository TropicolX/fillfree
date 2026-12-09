import type { Provider } from '../ai/provider';
import { replaying, type Recorded } from '../ai/recorded';
import { runTask, type Task } from '../ai/run-task';
import { theirsIn } from '../writing/rewrite';
import type { Answering } from '../writing/write';
import { opinionDrafted, whyDrafted } from './sample-card-drafting';
import { draftedAll } from './sample-drafting';
import type { MadeUpPerson } from './made-up-people';

/*
 * Every answer code took for a made-up person, from what their AI answered live as
 * recorded (`sample-drafts.json`, `sample-card-drafts.json`), for the checks and the blind judges to
 * read the same answers.
 */

/**
 * Whether `fixtures/` holds what their AI answered to the set as it's worded now. A request is
 * matched by what it sends, so when the set is reworded this goes false, which turns off every test
 * that replays it, until `sample-drafts.live.test.ts` records it again.
 */
export const RECORDED_ON_THIS_WORDING = true;

/** Each person's recorded requests, by name, as a fixture keeps them. */
export type RecordedFor = Readonly<Record<string, readonly Recorded[]>>;

/** An answer code took: its question, its words, and what it was written from where AI wrote it. */
export interface Taken {
  readonly asked: string;
  readonly words: string;
  readonly answering?: Answering;
  /**
   * What of it they gave fillfree themselves: what it was written from (`theirsIn`), or on the
   * opinion card their own line, not the view their AI offered them.
   */
  readonly theirs: string;
}

/** A recording replayed, with what each request sent kept as it was sent. */
function replayedInto(recorded: readonly Recorded[], sent: string[]) {
  const replay = replaying(recorded);
  const provider: Provider = {
    ...replay,
    structured: (request) => {
      sent.push(JSON.stringify(request.messages));
      return replay.structured(request);
    },
  };
  return <T>(task: Task<T>) =>
    runTask(task, { connected: [provider], log: { record: () => Promise.resolve() } });
}

/**
 * Every answer code took for them, from the drafts their questions got (`bank`) and their cards
 * got (`cards`), with each request their drafting sent kept in `sent`.
 */
export async function takenBy(
  person: MadeUpPerson,
  { bank, cards }: { readonly bank: RecordedFor; readonly cards: RecordedFor },
  sent: string[] = [],
): Promise<Taken[]> {
  const taken: Taken[] = [];
  for (const { question, checked, answering } of await draftedAll(
    person,
    replayedInto(bank[person.name] ?? [], sent),
  )) {
    if (checked?.ok === true && answering !== undefined) {
      const theirs = theirsIn(answering);
      taken.push({ asked: question.asked, words: checked.words, answering, theirs });
    }
  }
  const fromCards = replayedInto(cards[person.name] ?? [], sent);
  for (const { question, checked, answering } of await whyDrafted(person, fromCards)) {
    if (checked?.ok === true) {
      const theirs = theirsIn(answering);
      taken.push({ asked: question.asked, words: checked.words, answering, theirs });
    }
  }
  const opinion = await opinionDrafted(person, fromCards);
  taken.push({ asked: opinion.question.asked, words: opinion.words, theirs: opinion.line });
  return taken;
}
