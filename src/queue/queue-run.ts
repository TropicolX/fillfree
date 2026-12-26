import type { AgentElement, LeftEmpty } from '../agent/action';
import type { AgentPage, Remembered } from '../agent/loop';
import { agentRun, goalFor, type AgentServices, type AgentState } from '../app/panel/agent-run';
import type { Assessment } from '../questions/assessment';
import { AtCap } from './cap';
import {
  ASSESSMENTS_MOST,
  NO_AI_COMPANY_LONGEST,
  NO_AI_SAID_LONGEST,
  TOLD_MOST,
  type QueueItem,
} from './item';

/*
 * One application's run in the agent's queue (SPEC 4.9's batch applying): the
 * agent's run in its tab, as the side panel's is, with what it learns kept on the application's
 * row before it acts on it. The background can be put to sleep mid-run, and a run carried on
 * after it goes by what the row kept. How a run ended is told in the queue's words: paused for
 * the person in its tab, or over.
 */

/**
 * Where an application stands once its run is over, and why: paused for the person, over, to run
 * again in its tab later, as when the person's AI said "too many requests", or out, where every
 * free AI it may use has used up today's allowance (SPEC 4.9's "Running out").
 */
export interface QueueOutcome {
  state: 'paused' | 'ended' | 'later' | 'out';
  why: string;
  /** The code of the error it stopped on, as the side panel showed it, where it had one. */
  code?: string;
  /**
   * Where it paused for questions only the person can answer, or ready to submit with some they
   * were asked and left empty: the first, as the form words it, or its AI's words where it named
   * no field (`byAi`); and how many there are, where more than one.
   */
  question?: string;
  questions?: number;
  byAi?: true;
  /** The page it was going to, where it paused at a site fillfree may not use yet. */
  site?: string;
  /** What an employer that asks for no AI said, and its company, where it paused for that. */
  noAi?: { said: string; company?: string };
  /** The kinds of assessment on its page, where it paused for them, in the page's order. */
  assessments?: Assessment[];
  /** The assessments its runs have stopped for, for the next run to go on past (DESIGN 6). */
  toldOf?: string[];
  /** The questions its runs have stopped for, for the next run never to ask again. */
  askedOf?: string[];
}

/** A failure's code, kept with how it ended, where it has one. */
const coded = ({ code }: { code?: string }) => (code === undefined ? {} : { code });

/** How a row names a question with no words of its own: a row keeps none without some. */
const NO_WORDS = 'A question with no words';

/** Questions as a row keeps them: the first, as the form words it, and how many, if several. */
const questionsOf = ([first, ...rest]: readonly LeftEmpty[] = []) =>
  first === undefined
    ? {}
    : {
        question: first.words || NO_WORDS,
        ...(rest.length === 0 ? {} : { questions: rest.length + 1 }),
      };

/** Words as they are where they fit, else cut at a word to `most`, with "…". */
const upTo = (words: string, most: number): string =>
  words.length <= most ? words : `${words.slice(0, most - 1).replace(/\s+\S*$/u, '')}…`;

/** Keeps what a run learns on the application's row, as it learns it. */
export interface Learned {
  /** A page held words the person hasn't approved: auto-submit never sends them. */
  newWords: () => Promise<unknown>;
  /** A submit is about to be pressed: once kept, the queue never runs the application again. */
  pressing: () => Promise<unknown>;
  /**
   * What's still theirs on the pages it has read (`Remembered`), so no run after it sends the
   * application without that. Kept before each press, as that can turn the page, and as the run
   * ends: a rate limit, a used-up allowance or a restart of the background runs it on by itself.
   */
  theirs: (what: Theirs) => Promise<unknown>;
}

/** What they left empty, and what isn't known answered, as a row keeps them. */
export type Theirs = Pick<QueueItem, 'leftOf' | 'unreadOf'>;

/**
 * The page, with what the run learns on it kept first: new words before the model is asked
 * about the page that shows them, and a submit before it's pressed. Where keeping a press
 * fails, it isn't pressed.
 */
export function keptPage(page: AgentPage, learned: Learned): AgentPage {
  let elements: readonly AgentElement[] = [];
  return {
    ...page,
    read: async () => {
      const shown = await page.read();
      elements = shown.elements;
      if (elements.some(({ newWords }) => newWords === true)) await learned.newWords();
      return shown;
    },
    click: async (id) => {
      if (elements.find((each) => each.id === id)?.submits === true) await learned.pressing();
      return page.click(id);
    },
  };
}

/**
 * How a run's last state stands in the queue. Sent, or refused (LinkedIn), it's over and its tab
 * goes. A rate limit runs it again later. Every other way leaves it to the person, paused in its
 * tab as the run left it: ready to submit, a check or a question only they can answer, a run that
 * got stuck, or the AI failing.
 */
export function outcomeOf(state: AgentState): QueueOutcome {
  switch (state.is) {
    case 'ended': {
      const { ending } = state;
      if (ending.why === 'sent' || ending.why === 'refused') {
        return { state: 'ended', why: ending.why };
      }
      if (ending.why === 'asked') {
        const { ask } = ending;
        const asked = { state: 'paused', why: 'asked' } as const;
        if ('said' in ask) return { ...asked, question: ask.said, byAi: true };
        return { ...asked, ...questionsOf(ask.fields) };
      }
      if (ending.why === 'paused' && ending.pause.why === 'ready-to-submit') {
        // With what they were asked and left empty, for the row to say.
        return { state: 'paused', why: 'ready-to-submit', ...questionsOf(ending.pause.left) };
      }
      if (ending.why === 'paused' && ending.pause.why === 'site-access') {
        return { state: 'paused', why: 'site-access', site: ending.pause.url };
      }
      if (ending.why === 'paused' && ending.pause.why === 'asks-no-ai') {
        // Cut to what the row keeps: a posting's sentence is as long as it's written, and a row
        // that can't be kept would stay running.
        const said = upTo(ending.pause.said, NO_AI_SAID_LONGEST);
        const { company } = ending.pause;
        return {
          // Where they chose to write their own answers at the company, theirs to finish: it
          // isn't asked again, as the side panel doesn't ask again (DESIGN 6, "Next time").
          state: 'paused',
          why: ending.pause.chose === 'myself' ? 'own-answers' : 'asks-no-ai',
          noAi:
            company === undefined
              ? { said }
              : { said, company: upTo(company, NO_AI_COMPANY_LONGEST) },
        };
      }
      if (ending.why === 'paused' && ending.pause.why === 'assessment') {
        const kinds = ending.pause.found.map(({ assessment }) => assessment);
        return {
          state: 'paused',
          why: 'assessment',
          assessments: kinds.slice(0, ASSESSMENTS_MOST),
        };
      }
      return { state: 'paused', why: ending.why === 'paused' ? ending.pause.why : ending.why };
    }
    case 'no-ai':
      return state.why === 'all-spent'
        ? { state: 'out', why: 'allowance' }
        : { state: 'paused', why: 'no-ai' };
    case 'failed':
      // A rate limit the AI layer's own retries didn't get past slows the queue (SPEC 4.9). A
      // used-up allowance is out till one comes back, where it's a free one's: the runner asks.
      if (state.kind === 'rate-limit') return { state: 'later', why: 'rate-limit' };
      if (state.kind === 'quota') return { state: 'out', why: 'allowance', ...coded(state.said) };
      return { state: 'paused', why: `ai-${state.kind}`, ...coded(state.said) };
    case 'ready':
    case 'starting':
    case 'working':
      // A run's start resolves only once it's over, so these are never reached.
      return { state: 'paused', why: 'unfinished' };
  }
}

/**
 * Runs the agent on a queued application in its tab, going by what earlier runs on it kept, and
 * says how it ended. One whose submit was pressed is never run again: whether it went is the
 * person's to say (SPEC 3). One whose press couldn't be kept was never pressed, and says so:
 * the run ends as if it might have gone, which it can't have. Where the press
 * was refused as the day's cap is reached (`AtCap`), it's ready for the person to submit.
 */
export async function runQueued(
  item: QueueItem,
  services: AgentServices,
  learned: Learned,
  /** Stops the run at once, as the person's Stop does; it ends as cancelled. */
  stop?: AbortSignal,
): Promise<QueueOutcome> {
  if (item.pressedAt !== undefined) return { state: 'paused', why: 'submit-unclear' };
  let last: AgentState = { is: 'ready' };
  // Set from the press's own callback, which the type checker can't follow.
  const press: { unkept?: string } = {};
  // Its row is told of new words once.
  let toldNewWords = item.newWords === true;
  const keeping: Learned = {
    ...learned,
    newWords: async () => {
      if (toldNewWords) return;
      await learned.newWords();
      toldNewWords = true;
    },
    pressing: () =>
      learned.pressing().catch((error: unknown) => {
        press.unkept = error instanceof AtCap ? 'daily-cap' : 'stopped-before-submit';
        throw error;
      }),
  };
  // What earlier runs learned, kept on its row: new words, and the assessments it stopped for.
  const remembered: Remembered = {
    newWords: item.newWords === true,
    ...(item.toldOf === undefined ? {} : { toldOf: [...item.toldOf] }),
    ...(item.askedOf === undefined ? {} : { askedOf: [...item.askedOf] }),
    ...(item.leftOf === undefined ? {} : { leftOf: [...item.leftOf] }),
    ...(item.unreadOf === undefined ? {} : { unreadOf: [...item.unreadOf] }),
  };
  /** What's theirs, as the row keeps it: the latest, where there's too much. */
  const theirsNow = (): Theirs => ({
    ...(remembered.leftOf === undefined ? {} : { leftOf: remembered.leftOf.slice(-TOLD_MOST) }),
    ...(remembered.unreadOf === undefined
      ? {}
      : { unreadOf: remembered.unreadOf.slice(-TOLD_MOST) }),
  });
  let onRow = JSON.stringify(theirsNow());
  /** New words too, where the run is over, or its page has gone on, before a read shows them. */
  const keepLearned = async () => {
    if (remembered.newWords) await keeping.newWords();
    const what = theirsNow();
    const now = JSON.stringify(what);
    if (now === onRow) return;
    await learned.theirs(what);
    onRow = now;
  };
  const onPage = (answers: Parameters<AgentServices['page']>[0]): AgentPage => {
    const page = keptPage(services.page(answers), keeping);
    return {
      ...page,
      click: async (id) => {
        await keepLearned();
        return page.click(id);
      },
    };
  };
  const run = agentRun(
    { ...services, page: onPage },
    goalFor(item.title),
    (state) => {
      last = state;
    },
    remembered,
  );
  stop?.addEventListener(
    'abort',
    () => {
      run.stop();
    },
    { once: true },
  );
  const started = run.start();
  // Stopped before it began: it starts nothing.
  if (stop?.aborted === true) run.stop();
  await started;
  const outcome: QueueOutcome =
    press.unkept === undefined ? outcomeOf(last) : { state: 'paused', why: press.unkept };
  await keepLearned();
  // Stopped for assessments: the row keeps them with the others it stopped for, the latest kept
  // where there are too many. Those of the page it stopped on are the latest, and never more than
  // it keeps, so "Carry on" goes on past them all (DESIGN 6, "An assessment").
  const { toldOf, askedOf } = remembered;
  // Stopped for the person's answers: the row keeps the questions, so a run carried on asks none
  // of them again.
  if (outcome.why === 'asked' && askedOf !== undefined) {
    return { ...outcome, askedOf: askedOf.slice(-TOLD_MOST) };
  }
  return outcome.why === 'assessment' && toldOf !== undefined
    ? { ...outcome, toldOf: toldOf.slice(-TOLD_MOST) }
    : outcome;
}
