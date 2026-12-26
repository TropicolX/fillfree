import { askAfresh } from '../agent/their-part';
import { sameAsked } from '../bank/kept';
import type { NoAiChoice } from '../companies/no-ai-choice';
import { companyKey } from '../jobs/match';
import type { AppDb } from '../storage/db';
import { EntityRepository, type RepositoryOptions } from '../storage/entity-repository';
import { ANSWERS_MOST, QueueItem, TOLD_MOST, unstarted, type QueueInput } from './item';
import { NotQueueable, queueable } from './rules';

/**
 * What a pause keeps for the person: the code of the error it stopped on, the question it asked,
 * the site it was going to, what an employer that asks for no AI said, or the assessments on its
 * page; and the assessments and the questions its runs have stopped for, which it keeps as it
 * moves on.
 */
export type Paused = Partial<
  Pick<
    QueueItem,
    | 'code'
    | 'question'
    | 'questions'
    | 'byAi'
    | 'site'
    | 'noAi'
    | 'assessments'
    | 'toldOf'
    | 'askedOf'
  >
>;

/** An application with why it paused or ended gone, and what its pause kept with it. */
const settled = ({
  why: _why,
  code: _code,
  question: _asked,
  questions: _count,
  byAi: _whose,
  site: _site,
  noAi: _said,
  assessments: _found,
  ...rest
}: QueueItem) => rest;

/**
 * An application whose form is opened anew, empty again: what they answered or did on the old one
 * is gone, so its runs ask and tell them of it afresh, as the side panel's do from its start.
 */
const anew = ({ toldOf: _told, ...item }: QueueItem): QueueItem => {
  askAfresh(item);
  const { unreadOf } = item;
  return { ...item, ...(unreadOf === undefined ? {} : { unreadOf: unreadOf.slice(-TOLD_MOST) }) };
};

/** An application paused for an employer that asks for no AI, once the person has chosen. */
const chosen = (item: QueueItem, choice: NoAiChoice): QueueItem => {
  if (item.state !== 'paused' || item.why !== 'asks-no-ai') return item;
  return choice === 'their-ai'
    ? { ...settled(item), state: 'waiting', aiAllowed: true }
    : { ...item, why: 'own-answers' };
};

/** The agent's queue of applications, the first added first. */
export class QueueRepository extends EntityRepository<QueueItem, QueueInput> {
  constructor(db: AppDb, options?: RepositoryOptions) {
    super(db.queue, QueueItem, options);
  }

  /**
   * Adds applications to the end of the queue, each waiting: all of them, or, where one can't
   * be kept, none. Each is made a moment after the one before, the last in the
   * queue included, so the first added runs first: rows made in one millisecond, as a batch's
   * are, would otherwise sort in no order. A batch with a job that can't be queued, as
   * LinkedIn's can't, is refused whole, saying which and why (`NotQueueable`).
   */
  add(applications: readonly QueueInput[]): Promise<QueueItem[]> {
    for (const { address } of applications) {
      const allowed = queueable(address);
      if (!allowed.ok) return Promise.reject(new NotQueueable(address, allowed.why));
    }
    return this.table.db.transaction('rw', this.table, async () => {
      const last = await this.table.orderBy('createdAt').last();
      let at = Math.max(this.now(), (last?.createdAt ?? 0) + 1);
      const added: QueueItem[] = [];
      for (const application of applications) {
        added.push(await this.createAt({ ...application, state: 'waiting' }, at));
        at += 1;
      }
      return added;
    });
  }

  /**
   * Takes an application out of the queue, as if it had never been added, where fillfree hasn't
   * started on it, and returns it for `putBack`. Read and removed as one, so it never goes from
   * under a run: where one has `started`, or it's `gone` already, nothing changes.
   */
  takeOut(id: string): Promise<QueueItem | 'started' | 'gone'> {
    return this.table.db.transaction('rw', this.table, async () => {
      const item = await this.table.get(id);
      if (item === undefined) return 'gone';
      if (!unstarted(item)) return 'started';
      await this.table.delete(id);
      return item;
    });
  }

  /**
   * Puts an application taken out back where it was in the order. Not where the queue is to go to
   * its page already, as where the person added the job once more meanwhile, so it's never
   * applied to twice.
   */
  putBack(item: QueueItem): Promise<void> {
    return this.table.db.transaction('rw', this.table, async () => {
      const there = await this.table
        .filter(({ address, state }) => address === item.address && state !== 'ended')
        .count();
      if (there === 0) await this.table.add(QueueItem.parse(item));
    });
  }

  /** Every application in the queue, the first added first. */
  all(): Promise<QueueItem[]> {
    return this.table.orderBy('createdAt').toArray();
  }

  /** The applications in a state, the first added first. */
  inState(state: QueueItem['state']): Promise<QueueItem[]> {
    return this.table.where('state').equals(state).sortBy('createdAt');
  }

  /**
   * An application starts running, or runs again, in its tab in the queue's window: the one it
   * was in, or one just `opened` for it. Why it paused goes, and when it first started stays.
   */
  start(
    id: string,
    place: { tabId: number; windowId: number },
    at: number,
    { opened = false }: { opened?: boolean } = {},
  ): Promise<QueueItem> {
    return this.update(id, (item) => ({
      ...(opened ? anew(settled(item)) : settled(item)),
      ...place,
      state: 'running',
      startedAt: item.startedAt ?? at,
    }));
  }

  /** An application goes back to waiting, its tab no longer its own: it runs again from the start. */
  requeue(id: string): Promise<QueueItem> {
    return this.update(id, (item) => {
      const { tabId: _tab, windowId: _window, ...rest } = settled(item);
      return { ...rest, state: 'waiting' };
    });
  }

  /**
   * The person has done their part on a paused application: it waits its turn again, keeping
   * its tab, so it runs on there from where the page is now. One that's no longer paused, as
   * another of their pages may have moved it on, stays as it is.
   */
  carryOn(id: string): Promise<QueueItem> {
    return this.update(id, (item) =>
      item.state === 'paused' ? { ...settled(item), state: 'waiting' } : item,
    );
  }

  /**
   * What the person chose where it paused for an employer that asks for no AI (SPEC 2.4): their
   * AI, and it waits its turn again with their AI allowed; or their own answers, and it stays
   * theirs to finish in its tab (`own-answers`). The choice is the company's, so every other
   * application paused for that at the same company, by its key, follows it. One no longer
   * paused for that stays as it is.
   */
  async chooseNoAi(id: string, choice: NoAiChoice): Promise<QueueItem> {
    const company = (await this.get(id))?.noAi?.company;
    const key = company === undefined ? '' : companyKey(company);
    if (key !== '') {
      const same = (await this.inState('paused')).filter(
        (each) =>
          each.id !== id &&
          each.why === 'asks-no-ai' &&
          companyKey(each.noAi?.company ?? '') === key,
      );
      for (const each of same) await this.update(each.id, (item) => chosen(item, choice));
    }
    return this.update(id, (item) => chosen(item, choice));
  }

  /**
   * Keeps an answer for this application alone (`QueueItem.answers`), in place of one it kept for
   * the same question.
   */
  answer(id: string, given: { question: string; words: string }): Promise<QueueItem> {
    return this.update(id, (item) => ({
      ...item,
      answers: [
        ...(item.answers ?? []).filter(({ question }) => !sameAsked(question, given.question)),
        given,
      ],
    }));
  }

  /**
   * Keeps the story a run wrote a question's answer from (`QueueItem.storiesUsed`), in place of one
   * kept for the same question, the latest kept where there are too many.
   */
  storyUsed(id: string, used: { question: string; entryId: string }): Promise<QueueItem> {
    return this.update(id, (item) => ({
      ...item,
      storiesUsed: [
        ...(item.storiesUsed ?? []).filter(({ question }) => !sameAsked(question, used.question)),
        used,
      ].slice(-ANSWERS_MOST),
    }));
  }

  /**
   * Keeps the bank entry a draft or kept answer a run put on a page came from
   * (`QueueItem.entriesUsed`), in place of one kept for the same question, the latest kept where
   * there are too many.
   */
  entryUsed(id: string, used: { question: string; entryId: string }): Promise<QueueItem> {
    return this.update(id, (item) => ({
      ...item,
      entriesUsed: [
        ...(item.entriesUsed ?? []).filter(({ question }) => !sameAsked(question, used.question)),
        used,
      ].slice(-ANSWERS_MOST),
    }));
  }

  /**
   * Keeps what an application's run has learned: new words on a page, a submit pressed, that it
   * stopped for the application's capture card, or what's still theirs on its pages.
   */
  learned(
    id: string,
    what:
      | { newWords: true }
      | { pressedAt: number }
      | { captureAsked: true }
      | Pick<QueueItem, 'leftOf' | 'unreadOf' | 'begunOf'>,
  ): Promise<QueueItem> {
    return this.update(id, what);
  }

  /**
   * The person's AI said "too many requests" again: the application keeps its tab, and runs
   * there again no sooner than `at`. It counts the times in a row.
   */
  later(id: string, at: number): Promise<QueueItem> {
    return this.update(id, (item) => ({
      ...item,
      notBefore: at,
      limited: (item.limited ?? 0) + 1,
    }));
  }

  /**
   * Every free AI's allowance is used up: the application keeps its tab, and runs there again no
   * sooner than `at`, when the first comes back. Not a rate limit: a count of those from before
   * goes, so its row says why it waits, and the next starts afresh.
   */
  rest(id: string, at: number): Promise<QueueItem> {
    return this.update(id, (item) => {
      const { limited: _times, ...rest } = item;
      return { ...rest, notBefore: at };
    });
  }

  /**
   * An application has stopped for the person, in its tab, and why, with what the pause keeps
   * for them (`Paused`).
   */
  pause(id: string, why: string, kept: Paused = {}): Promise<QueueItem> {
    return this.update(id, (item) => {
      const { notBefore: _wait, limited: _times, ...rest } = settled(item);
      return { ...rest, state: 'paused', why, ...kept };
    });
  }

  /**
   * An application is over, and how: its tab is closed. A skip at a site the person didn't allow
   * keeps that site (`kept`), for the page to say which.
   */
  end(id: string, why: string, kept: Pick<Paused, 'site'> = {}): Promise<QueueItem> {
    return this.update(id, (item) => {
      const {
        tabId: _closed,
        windowId: _window,
        notBefore: _wait,
        limited: _times,
        ...rest
      } = settled(item);
      return { ...rest, state: 'ended', why, ...kept };
    });
  }
}
