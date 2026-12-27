import { ProviderError } from '../ai/errors';
import { buildMessages } from '../ai/prompt';
import type { Message, Provider } from '../ai/provider';
import { postingAt } from '../boards/posting';
import type { CodeFill } from '../engine/run';
import {
  checked,
  isAside,
  isEmpty,
  Turn,
  type Action,
  type AgentElement,
  type AskedField,
  type LeftEmpty,
  type Refused,
} from './action';
import { newWordsIn } from './new-words';
import {
  DEFAULT_POLICY,
  judged,
  mayStart,
  type Blocker,
  type Found,
  type NoAiHold,
  type Pause,
  type Policy,
} from './policy';
import { askedAs, askedOf, forgetAsked, submitOf, theirPart, type Shown } from './their-part';
import { oneLine, pageView, shownAs } from './view';

/*
 * The auto-apply agent's loop (SPEC 3): one action a turn. Code goes first on each
 * page, the model is shown the page and the run's memory and picks one action, code checks it and
 * does it, and the model sees what came of it next turn. Code, not the model, decides when a run
 * is stuck or looping, or has used its budget, and stops it.
 */

/**
 * What came of an action on the page: done, with what the field holds after a fill, or not. Where
 * the page moved on as it was done, whether it took isn't known. Nor is it quite where the page
 * `refused` it: a form that goes on to its next step by itself takes the field away before it can
 * say it took.
 */
export type Outcome =
  { done: true; value?: string } | { done: false; why: string; movedOn?: true; refused?: true };

/**
 * Hears of an answer the person hasn't approved, by its field: as it's on its way in, and again
 * once it's known what came of it.
 */
export type NewAnswer = (field: Pick<AgentElement, 'id' | 'label'>, outcome?: Outcome) => void;

/** The page the agent works on, through fillfree's script there. */
export interface AgentPage {
  /**
   * The page now: its address, every element the model may act on, what it puts in the way that
   * only the person gets past (a bot check, making an account, an email to verify), and the
   * form's own sentence asking applicants not to use AI, where it has one (`noAiAsked`).
   */
  read(): Promise<{
    address: string;
    elements: AgentElement[];
    blocker?: Blocker;
    asksNoAi?: string;
    /** The assessments on it still to do, the person's, in the page's order (SPEC 2.4). */
    assessments?: readonly Found[];
  }>;
  /**
   * Code first: fills what the profile and the saved answers cover here, and says how many, a job
   * or a school it put in whole as one. A stop is heard between one field and the next. `told`
   * hears of each as it goes in.
   */
  codeFirst(signal?: AbortSignal, told?: (fill: CodeFill) => void): Promise<number>;
  /**
   * Then the open questions the person's stories and notes cover, each written from one on their
   * AI as the side panel's draft is, and says how many it filled. Left out, the model answers them.
   * A stop lets go of what's being written, and nothing more goes in. `told` hears of each.
   */
  draftFirst?(signal?: AbortSignal, told?: NewAnswer): Promise<number>;
  /**
   * Before those, the closed questions their resume answers, each picked from it on their AI, and
   * years in the kind of role, from the jobs their AI names: says how many it filled, and how many
   * it left, which are the person's, never the model's. Left out, the model answers the closed
   * questions. A stop lets go of the picking, and nothing more goes in. `told` hears of each.
   */
  pickFirst?(signal?: AbortSignal, told?: NewAnswer): Promise<{ filled: number; left: number }>;
  /**
   * The questions here only the person can answer that nothing asked them before the start, in the
   * page's order, by their fields: the run stops for them once code has filled the rest. Left out,
   * it stops for none.
   */
  stopsFor?(): Promise<readonly AskedField[]>;
  /** Presses a button or a link: `sends` where the run takes it for the application's submit. */
  click(id: string, sends?: boolean): Promise<Outcome>;
  fill(id: string, value: string): Promise<Outcome>;
  scroll(direction: 'up' | 'down'): Promise<Outcome>;
  goTo(url: string): Promise<Outcome>;
  /**
   * Whether the application went, as the page shows it after a submit: a confirmation page or
   * message, or the address it moved to ('sent'); the form back with its errors ('not-sent'); or
   * nothing that says ('unknown').
   */
  sent(): Promise<'sent' | 'not-sent' | 'unknown'>;
}

/** Whether the person has stopped the run: read afresh, as a stop can come during any wait. */
const stoppedBy = (signal: AbortSignal | undefined) => signal?.aborted === true;

/** How much a run may take: turns, and milliseconds. */
export interface Budget {
  turns: number;
  ms: number;
}

export type { AskedField };

/**
 * What a run stopped for the person asks of them: the fields on the page they're to answer, in
 * the page's order, each in the form's own words; or, where its AI asked them and named no field
 * on the page, its words, which are the AI's and never the form's.
 */
export type Ask = { fields: readonly [AskedField, ...AskedField[]] } | { said: string };

/**
 * The form's submit where a run asks the person on the page it's on, and it can be pressed: once
 * they've answered or skipped every question, the application may be ready for them to submit,
 * with no more of the run (DESIGN 6, "The end, read from the form").
 */
export interface AtSubmit {
  submit: AgentElement;
  /** What the policy would stop a press of it for: none where the run would send it itself. */
  pause?: Pause;
  /** The run was at its end, with all it could fill in: not one that stopped on its way there. */
  reached: boolean;
  /** What earlier stops asked them and they left empty, on the steps before and here. */
  left: readonly LeftEmpty[];
}

/** How a run ended. */
export type Ending =
  | { why: 'stopped'; reason: string }
  | { why: 'asked'; ask: Ask; atSubmit?: AtSubmit }
  | { why: 'stuck'; reason: string }
  | { why: 'budget' }
  | { why: 'cancelled' }
  /**
   * Stopped for the person by the policy, before the action it names (SPEC 4.9), with the
   * element that action is on as the page showed it, for the person to see what it was.
   */
  | { why: 'paused'; pause: Pause; element?: AgentElement }
  /** On a page the agent never works on: LinkedIn (SPEC 2.4). */
  | { why: 'refused'; reason: string }
  /** The application went, once, as the page confirmed it. */
  | { why: 'sent' };

/**
 * What the runs in one tab remember between them: whether any page of the application there held
 * a new answer (`newWords`), so auto-submit never sends a draft or a model's choice from a step
 * the form has moved past, in this run or an earlier one, and the job those were for.
 */
export interface Remembered {
  newWords: boolean;
  /**
   * The assessments the person was stopped for, done or left, by `toldOf`, or a page of more than
   * `PAGE_MOST` by its address: the run never stops for one again (DESIGN 6, "An assessment").
   */
  toldOf?: string[];
  /** The job the tab's application is for, by its board's address, once a page named one. */
  job?: string;
  /**
   * The questions the runs stopped for, each by the form's words (`askedAs`), answered since or
   * not: no run stops for one again, as one they left empty is one they skipped (DESIGN 6, "The
   * end, read from the form"). Those nothing asked before the start, the run then answers.
   */
  askedOf?: string[];
  /**
   * Those of them they left empty, as each step of the form was last read: a form of several steps
   * leaves a question behind, and one left empty is never sent for them.
   */
  leftOf?: string[];
  /**
   * What was theirs and open on a page as it was last read, asked since or not. On a page after it
   * nothing says they answered, whoever went on from it, so the application is theirs to send.
   */
  unreadOf?: string[];
  /**
   * The application's questions on the first page that showed one answered, by the form's words.
   * Past that page the form is open, so an "Apply" sends it, though nothing there says so.
   */
  begunOf?: string[];
}

/**
 * An assessment as the run remembers telling the person of it: its kind and its words, cut to
 * what the queue's row keeps of them (`QueueItem.toldOf`).
 */
const toldOf = ({ assessment, label }: Found) => `${assessment}|${oneLine(label).slice(0, 200)}`;

/**
 * The most assessments on a page the run remembers one by one. A page with more is remembered by
 * its address, so a row that keeps only so many (`QueueItem.toldOf`, which keeps at least this
 * many) never loses some of the page it stopped on, and carrying on always goes on.
 */
export const PAGE_MOST = 50;

/** A page of more than `PAGE_MOST` assessments, as the run remembers telling the person of it. */
const toldOfPage = (address: string) => `*|${oneLine(address).slice(0, 200)}`;

/** The assessments on a page that the person hasn't been stopped for. */
export function untoldOn(
  { address, assessments = [] }: Awaited<ReturnType<AgentPage['read']>>,
  { toldOf: told = [] }: Remembered,
): readonly Found[] {
  if (told.includes(toldOfPage(address))) return [];
  return assessments.filter((each) => !told.includes(toldOf(each)));
}

/**
 * The job a page's address names on a board fillfree knows, or nothing: a page that names none,
 * such as an employer's own site, never starts the memory afresh, so it fails safe.
 */
function jobAt(address: string): string | undefined {
  const posting = postingAt(address);
  if (posting?.job === undefined) return undefined;
  return [posting.board, posting.company ?? '', posting.job].join('|');
}

/** One turn, as the run's log keeps it. */
export interface TurnLog {
  turn: number;
  address: string;
  /** What code filled before the model was asked. */
  codeFilled: number;
  /** The action done, or, where the answer was a wait, why. */
  action?: Action;
  waited?: string;
  outcome?: Outcome;
  /** A page's fills code refused, each with why. */
  refused?: readonly Refused[];
}

/** An action done to the page itself: a page's fills are each told as one of these. */
export type OneAction = Exclude<Action, { action: 'fill_page' | 'ask_user' | 'stop' }>;

/**
 * One thing the run does, told as it happens, so the person can watch it work (SPEC 4.9):
 * each field code fills, when their AI is at work, each action as it's about to be done on the
 * element it names, and what came of it. The model's waits stay inside the harness.
 */
export type RunEvent =
  | ({ is: 'code' } & CodeFill)
  /** What code filled with answers written from what the person told fillfree. */
  | { is: 'drafted'; filled: number }
  /** What code filled with the choices their AI picked from the resume. */
  | { is: 'picked'; filled: number }
  /** Waiting on the person's AI, whatever it's asked, until the next of these. */
  | { is: 'looking' }
  /** Why the model stopped, where the run then ends as its form does, not as the model says. */
  | { is: 'stopped'; reason: string }
  | { is: 'doing'; action: OneAction; element?: AgentElement }
  | { is: 'done'; action: OneAction; element?: AgentElement; outcome: Outcome };

/** What a model's answer is taken as when the run was stopped while it answered. */
const STOPPED = Symbol('stopped');

/** The same action on the same page this many times is a loop. */
const SAME_ACTION = 3;
/** This many waits in a row is a run that can't go on. */
const WAITS_IN_A_ROW = 3;
const THREE_WAITS = 'Three answers in a row were waits.';
/** The page unchanged for this many turns is a run making no progress. */
const NO_PROGRESS = 5;

const SYSTEM =
  'You move a job application forward, one action a turn, on the page you are shown. Each ' +
  'element has a short ID such as e12: act on elements only by their IDs. Answer with exactly ' +
  'one action; to fill several fields at once, fill the page in one call. Fields fillfree ' +
  'already filled are done; never change them, nor answer a question or press a button marked ' +
  "as the person's: where one is all that's left, ask the person. " +
  'Ask the person when something needs them, naming the fields you need them for by their ' +
  "IDs: they're shown each field as the form words it, and your question only where no field " +
  'on the page is what you need. Never ask again for one they left empty: answer it if you can, ' +
  'or go on without it. Stop when the form is filled up to its submit button. The goal and what ' +
  'has been done so far are in the block for this run; the page is in its own block.';

/** The marked block code's memory of the run goes in: it holds page text, so it's data too. */
const THIS_RUN = 'fillfree: this run';

/** What came of something done, in words. */
const said = (outcome: Outcome) => (outcome.done ? 'done' : `didn't take (${outcome.why})`);

/** What the page shows, to tell one turn's page from the next. */
const shapeOf = ({ address, elements }: { address: string; elements: AgentElement[] }) =>
  JSON.stringify([address, elements.map(({ id, label, value }) => [id, label, value ?? ''])]);

/**
 * Code's memory of the run, shown to the model every turn: the goal, what's done, what's left on
 * the page, and what came of its last answer. Its labels and what the model sent back can hold
 * page text, so the memory goes to the model as a marked block, never in its instructions, and
 * each of those is on one line and quoted, as in the page's view.
 */
function memoryOf(
  goal: string,
  done: readonly string[],
  elements: AgentElement[],
  asked: readonly string[],
  last: string,
) {
  const named = ({ id, label }: AgentElement) => `${id} ${JSON.stringify(shownAs(label))}`;
  const left = elements
    .filter(
      (each) =>
        !['button', 'link'].includes(each.role) &&
        each.locked !== true &&
        each.guarded !== true &&
        each.assessment !== true &&
        !isAside(each) &&
        !each.value,
    )
    .map(named);
  const skipped = elements.filter(
    (each) => each.assessment !== true && isEmpty(each) && asked.includes(askedAs(askedOf(each))),
  );
  return [
    `Goal: ${oneLine(goal)}`,
    `Done so far: ${done.length === 0 ? 'nothing yet.' : done.map(oneLine).join('; ')}`,
    `Still empty on this page: ${left.length === 0 ? 'nothing.' : left.join(', ')}`,
    skipped.length === 0
      ? ''
      : `The person was asked these and left them empty: ${skipped.map(named).join(', ')}`,
    last === '' ? '' : `Your last answer: ${oneLine(last)}`,
  ]
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Does one action the page can take, and says what came of it for the run's memory. A page's
 * fills go in one at a time, each said, with those code refused and why (SPEC 4.9); the person's
 * stop is heard between them, and the fills left are said.
 */
async function perform(
  page: AgentPage,
  action: Action,
  sends: boolean,
  refused: readonly Refused[],
  signal?: AbortSignal,
  tell: (action: OneAction, outcome?: Outcome) => void = () => undefined,
): Promise<{ outcome: Outcome; told: string }> {
  /** Does one action, told as it begins and as it ends. */
  const one = async (single: OneAction, doing: () => Promise<Outcome>) => {
    tell(single);
    const outcome = await doing();
    tell(single, outcome);
    return outcome;
  };
  switch (action.action) {
    case 'click': {
      const outcome = await one(action, () => page.click(action.id, sends));
      return { outcome, told: `click ${action.id}: ${said(outcome)}` };
    }
    case 'fill': {
      const outcome = await one(action, () => page.fill(action.id, action.value));
      return { outcome, told: `fill ${action.id} with "${action.value}": ${said(outcome)}` };
    }
    case 'fill_page': {
      const each: string[] = [];
      let any = false;
      for (const [at, { id, value }] of action.fills.entries()) {
        if (signal?.aborted === true) {
          const left = action.fills.slice(at).map((fill) => fill.id);
          each.push(`stopped by the person before ${left.join(', ')}`);
          break;
        }
        const outcome = await one({ action: 'fill', id, value }, () => page.fill(id, value));
        any ||= outcome.done;
        each.push(`${id} ${said(outcome)}`);
      }
      const notDone = refused.map(({ id, why }) => `${id} not filled (${why})`);
      const outcome: Outcome = any ? { done: true } : { done: false, why: 'no fill took' };
      return { outcome, told: `fill the page: ${[...each, ...notDone].join(', ')}` };
    }
    case 'scroll': {
      const outcome = await one(action, () => page.scroll(action.direction));
      return { outcome, told: `scroll ${action.direction}: ${said(outcome)}` };
    }
    case 'go_to': {
      const outcome = await one(action, () => page.goTo(action.url));
      return { outcome, told: `go to ${action.url}: ${said(outcome)}` };
    }
    case 'ask_user':
    case 'stop':
      return { outcome: { done: true }, told: action.action };
  }
}

/**
 * Runs the agent on a page until it stops, asks the person, gets stuck, uses its budget or is
 * cancelled. An answer that isn't a valid action is a wait, and a model that can't answer in a
 * known shape answers nothing; any other failure of the model ends the run with it.
 */
export async function runAgent({
  goal,
  page,
  model,
  budget,
  policy = DEFAULT_POLICY,
  mayUse = () => Promise.resolve(true),
  approved,
  remembered = { newWords: false },
  learned = () => Promise.resolve(),
  every = false,
  now = Date.now,
  signal,
  onEvent = () => undefined,
  heldBy = () => Promise.resolve(undefined),
}: {
  goal: string;
  page: AgentPage;
  model: Provider;
  budget: Budget;
  policy?: Policy;
  /** Whether fillfree may use a site already (SPEC 2.7): asked before the agent goes to one. */
  mayUse?: (address: string) => Promise<boolean>;
  /**
   * The one action the person approved where "review every step" stopped before it: done once,
   * if the model answers it again, with no stop for review. Anything else still stops.
   */
  approved?: Action;
  /** What earlier runs on this application remembered, kept up to date for the next. */
  remembered?: Remembered;
  /**
   * Hears that a page was read, once `remembered` has what it shows, before anything else is done:
   * the browser can stop the background while the model is asked.
   */
  learned?: () => Promise<void>;
  /** The person asked it to keep filling: what the form can do without is asked for too. */
  every?: boolean;
  now?: () => number;
  signal?: AbortSignal;
  /** Hears each thing the run does as it happens; one that fails never stops the run. */
  onEvent?: (event: RunEvent) => void;
  /**
   * Where the employer asks for no AI and the person hasn't chosen to use theirs there (SPEC
   * 2.4): what it said, its company where known, and whether they chose to write their own.
   * Asked of each page before the model is, with the form's own sentence where it has one;
   * nothing where the run may go on.
   */
  heldBy?: (address: string, said: string | undefined) => Promise<NoAiHold | undefined>;
}): Promise<{ ending: Ending; log: TurnLog[] }> {
  let approval = approved === undefined ? undefined : JSON.stringify(approved);
  let looking = false;
  const announce = (event: RunEvent) => {
    // Once for each wait, however many times the AI is asked in it.
    if (event.is === 'looking' && looking) return;
    looking = event.is === 'looking';
    try {
      onEvent(event);
    } catch {
      // The person's view of the run failing is no reason to stop it, or to act differently.
    }
  };
  const log: TurnLog[] = [];
  const done: string[] = [];
  const seen = new Map<string, number>();
  const started = now();
  let last = '';
  let waits = 0;
  let unchanged = 0;
  let before = '';
  const theirs = theirPart(remembered, policy, every);
  const fresh = newWordsIn(remembered);
  /**
   * Reads the page, remembering what's new on it and what's still theirs before anything there can
   * end the run.
   */
  const read = async () => {
    const found = await page.read();
    // Another job's application in the tab starts afresh; a new title or a new step doesn't.
    const job = jobAt(found.address);
    if (job !== undefined) {
      if (remembered.job !== undefined && remembered.job !== job) {
        fresh.forget();
        delete remembered.toldOf;
        forgetAsked(remembered);
      }
      remembered.job = job;
    }
    const shown = { ...found, elements: theirs.withSubmit(found.elements) };
    fresh.read(shown.elements);
    theirs.note(shown.elements, untoldOn(shown, remembered).length > 0);
    await learned();
    return shown;
  };
  /** A run that can't go on: over as its form is, where it's at its end, or stuck. */
  const stuck = (shown: Shown, reason: string) => ({
    ending: theirs.end(shown) ?? ({ why: 'stuck', reason } as const),
    log,
  });
  for (let turn = 1; ; turn += 1) {
    if (signal?.aborted === true) return { ending: { why: 'cancelled' }, log };
    if (turn > budget.turns || now() - started >= budget.ms) {
      return { ending: { why: 'budget' }, log };
    }
    // Where the run is, before anything is done on the page: code never fills a LinkedIn page in
    // a run either, whether the run starts there or is sent there.
    let shown = await read();
    const start = mayStart(shown.address);
    if (!start.ok) return { ending: { why: 'refused', reason: start.why }, log };
    // Only the person gets past a bot check, making an account or verifying an email: the run
    // stops for them before anything is filled or the model asked, and nothing tries to get
    // round it.
    if (shown.blocker !== undefined) {
      return { ending: { why: 'paused', pause: { why: shown.blocker } }, log };
    }
    // Named to the model, as the page shows each put in whole as words now, not as fields.
    const whole: string[] = [];
    const codeFilled = await page.codeFirst(signal, (fill) => {
      if (fill.from === 'added') whole.push(JSON.stringify(shownAs(fill.words)));
      announce({ is: 'code', ...fill });
    });
    // Stopped between one field and the next: the run is over there, as they said, whatever else
    // the page would have stopped it for.
    if (stoppedBy(signal)) return { ending: { why: 'cancelled' }, log };
    if (codeFilled > 0) {
      const fields = codeFilled - whole.length;
      if (fields > 0) {
        done.push(`fillfree filled ${String(fields)} field${fields === 1 ? '' : 's'} itself`);
      }
      if (whole.length > 0) done.push(`fillfree added these itself, whole: ${whole.join(', ')}`);
      shown = await read();
      // Filling a form can bring a bot check up.
      if (shown.blocker !== undefined) {
        return { ending: { why: 'paused', pause: { why: shown.blocker } }, log };
      }
    }
    // Where the employer asks for no AI and they haven't chosen to use theirs here, the run stops
    // for them once code has filled what it knows, as the panel does without AI, before its
    // model is asked anything of the page (SPEC 2.4).
    const held = await heldBy(shown.address, shown.asksNoAi);
    if (held !== undefined) {
      return {
        ending: { why: 'paused', pause: { why: 'asks-no-ai', ...held, address: shown.address } },
        log,
      };
    }
    // An assessment is the person's: the run stops for every one the page holds that they
    // weren't told of, once code has filled what it knows, before its model is asked anything
    // of the page, so nothing about one goes to it (SPEC 2.4; DESIGN 6, "An assessment").
    const found = untoldOn(shown, remembered);
    if (found.length > 0) {
      const toldBefore = remembered.toldOf ?? [];
      const onPage = shown.assessments ?? [];
      // All of the page goes last, told before or not, so a row that keeps the latest never cuts
      // the page it stopped on, and carrying on goes past it.
      const told =
        onPage.length > PAGE_MOST ? [toldOfPage(shown.address)] : [...new Set(onPage.map(toldOf))];
      remembered.toldOf = [...toldBefore.filter((each) => !told.includes(each)), ...told];
      return { ending: { why: 'paused', pause: { why: 'assessment', found } }, log };
    }
    // The closed questions their resume answers are picked from it, then the open ones their
    // stories and notes cover are written from them, once nothing holds the run here, before its
    // model is asked anything of the page (SPEC 4.14): both are new answers. Picked first, so a
    // question a pick brings up is written in the same turn.
    announce({ is: 'looking' });
    const picked = (await page.pickFirst?.(signal, fresh.putting)) ?? { filled: 0, left: 0 };
    if (stoppedBy(signal)) return { ending: { why: 'cancelled' }, log };
    if (picked.filled > 0) {
      const { filled } = picked;
      announce({ is: 'picked', filled });
      done.push(
        `fillfree chose ${String(filled)} answer${filled === 1 ? '' : 's'} from the person's resume`,
      );
    }
    announce({ is: 'looking' });
    const drafted = (await page.draftFirst?.(signal, fresh.putting)) ?? 0;
    if (stoppedBy(signal)) return { ending: { why: 'cancelled' }, log };
    if (drafted > 0) {
      announce({ is: 'drafted', filled: drafted });
      done.push(
        `fillfree wrote ${String(drafted)} answer${drafted === 1 ? '' : 's'} from what the person told it`,
      );
    }
    // Read again where anything went in, or may have, or a question became the person's, so the
    // model's view of the page says so.
    if (picked.filled + picked.left + drafted > 0 || fresh.unread()) {
      shown = await read();
      if (shown.blocker !== undefined) {
        return { ending: { why: 'paused', pause: { why: shown.blocker } }, log };
      }
    }
    // What's left that only the person can answer, never asked them before the start, stops the
    // run for them once, all of the page's at one stop, before its model is asked anything of the
    // page (SPEC 4.14). Carried on, the run answers them.
    const onlyTheirs = ((await page.stopsFor?.()) ?? []).map(({ id, words }) => ({
      id,
      words: shownAs(words),
    }));
    const stopsFor = theirs.stopFor(onlyTheirs, shown);
    if (stopsFor !== undefined) return { ending: stopsFor, log };
    const shape = shapeOf(shown);
    unchanged = shape === before ? unchanged + 1 : 0;
    before = shape;
    if (unchanged >= NO_PROGRESS) {
      return stuck(shown, 'The page has not changed in five turns.');
    }
    announce({ is: 'looking' });
    const messages: Message[] = buildMessages({
      system: SYSTEM,
      task: 'Answer with the next action.',
      pages: [
        {
          source: THIS_RUN,
          text: memoryOf(goal, done, shown.elements, remembered.askedOf ?? [], last),
        },
        { source: shown.address, text: pageView(shown.elements) },
      ],
    });
    const answer = await model
      .structured({ messages, name: 'next_step', schema: Turn, ...(signal ? { signal } : {}) })
      .then(({ value }) => value as unknown)
      .catch((error: unknown) => {
        if (error instanceof ProviderError && error.kind === 'invalid-output') return undefined;
        // Stopped while the model was answering: the run ends as cancelled, with its log.
        if (
          signal?.aborted === true ||
          (error instanceof ProviderError && error.kind === 'cancelled')
        ) {
          return STOPPED;
        }
        throw error;
      });
    if (answer === STOPPED) return { ending: { why: 'cancelled' }, log };
    const check = checked(answer, shown.elements);
    if (!check.ok) {
      log.push({ turn, address: shown.address, codeFilled, waited: check.why });
      // Pressing what starts an assessment: where there's no submit, the way on is the person's, so
      // the run hands the application over to them, as at a submit with a question of theirs (SPEC
      // 2.4). They were told of it, so with a submit there, the run goes on without it.
      if (check.handOver !== undefined && submitOf(shown.elements) === undefined) {
        return { ending: { why: 'asked', ask: { fields: [askedOf(check.handOver)] } }, log };
      }
      last = `it was a wait: ${check.why}`;
      waits += 1;
      if (waits >= WAITS_IN_A_ROW) return stuck(shown, THREE_WAITS);
      continue;
    }
    const { action } = check;
    // Whether the form is done is read from the form, never taken from the model's word (DESIGN
    // 6, "The end, read from the form"); its reason is still told.
    if (action.action === 'stop') {
      const { reason } = action;
      log.push({ turn, address: shown.address, codeFilled, action });
      const end = theirs.end(shown);
      if (end === undefined) return { ending: { why: 'stopped', reason }, log };
      announce({ is: 'stopped', reason });
      return { ending: end, log };
    }
    if (action.action === 'ask_user') {
      const ending = theirs.askOf(action, shown);
      if ('asked' in ending) {
        const ids = ending.asked.join(', ');
        const why = `There's nothing to ask the person of ${ids}: go on without asking.`;
        log.push({ turn, address: shown.address, codeFilled, waited: why });
        last = `it was a wait: ${why}`;
        waits += 1;
        if (waits >= WAITS_IN_A_ROW) return stuck(shown, THREE_WAITS);
        continue;
      }
      log.push({ turn, address: shown.address, codeFilled, action });
      return { ending, log };
    }
    // The policy, in code, before anything is done: a wait, a stop for the person, or go on.
    const element =
      'id' in action ? shown.elements.find((each) => each.id === action.id) : undefined;
    // A question fillfree never guesses with no saved answer is the person's (SPEC 2.4): as the
    // run comes to the submit, in every mode, it hands the application over and asks them, rather
    // than send it with that question unanswered, and with it what the form still needs. One they
    // were asked and left empty isn't asked again, and the submit is then theirs.
    if (action.action === 'click' && element?.submits === true) {
      const end = theirs.beforeSubmit(element, shown);
      if (end !== undefined) {
        log.push({ turn, address: shown.address, codeFilled, action });
        return { ending: end, log };
      }
    }
    let verdict = judged(action, element, shown.address, policy, remembered.newWords);
    // The person's approval of this very action, given where the run stopped for review: it
    // passes the review once, and only the review.
    if (
      'pause' in verdict &&
      verdict.pause.why === 'review' &&
      approval !== undefined &&
      JSON.stringify(action) === approval
    ) {
      approval = undefined;
      verdict = { allow: true };
    }
    if ('pause' in verdict) {
      log.push({ turn, address: shown.address, codeFilled, action });
      const on = element === undefined ? {} : { element };
      return { ending: { why: 'paused', pause: verdict.pause, ...on }, log };
    }
    if (!verdict.allow) {
      log.push({ turn, address: shown.address, codeFilled, waited: verdict.why });
      last = `it was a wait: ${verdict.why}`;
      waits += 1;
      if (waits >= WAITS_IN_A_ROW) return stuck(shown, THREE_WAITS);
      continue;
    }
    // A site fillfree may not use yet is the person's to allow, or to skip the job over. Asked
    // only once the policy allows going there, so the person is never asked to allow LinkedIn.
    if (action.action === 'go_to' && !(await mayUse(action.url))) {
      log.push({ turn, address: shown.address, codeFilled, action });
      const { host } = new URL(action.url);
      return {
        ending: { why: 'paused', pause: { why: 'site-access', host, url: action.url } },
        log,
      };
    }
    // Counted only once an action passes the policy too: a policy wait is a wait.
    waits = 0;
    // The same page by what it shows, not its address: a form of several steps at one address
    // presses the same "Next" on each.
    const key = JSON.stringify([shape, action]);
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    if (times >= SAME_ACTION) {
      log.push({ turn, address: shown.address, codeFilled, action });
      return stuck(shown, 'The same action on the same page three times.');
    }
    const refused = check.refused ?? [];
    const submitting = action.action === 'click' && element?.submits === true;
    // Each action told as it begins and ends, on the element it names as the page showed it.
    const tell = (single: OneAction, outcome?: Outcome) => {
      const on = 'id' in single ? shown.elements.find((each) => each.id === single.id) : undefined;
      if (single.action === 'fill' && on !== undefined) fresh.putting(on, outcome);
      const about = { action: single, ...(on === undefined ? {} : { element: on }) };
      announce(
        outcome === undefined ? { is: 'doing', ...about } : { is: 'done', ...about, outcome },
      );
    };
    const { outcome, told } = await perform(page, action, submitting, refused, signal, tell).catch(
      (error: unknown) => {
        // A submit press that fails outright (a timeout, the page torn down) is still followed
        // by asking whether the application went, below: an error out of the run would leave a
        // retry to press it again.
        if (!submitting) throw error;
        const failed: Outcome = {
          done: false,
          why: error instanceof Error ? error.message : String(error),
        };
        tell(action, failed);
        return { outcome: failed, told: `click ${action.id}: ${said(failed)}` };
      },
    );
    log.push({
      turn,
      address: shown.address,
      codeFilled,
      action,
      outcome,
      ...(refused.length === 0 ? {} : { refused }),
    });
    done.push(told);
    last = told;
    // A submit is never pressed twice (SPEC 3): whatever came of the press, done or timed out,
    // the page is asked whether the application went. It went, and the run ends there; anything
    // else is the person's to tell, never a reason to press again.
    if (submitting) {
      const went = await page.sent().catch(() => 'unknown' as const);
      return went === 'sent'
        ? { ending: { why: 'sent' }, log }
        : { ending: { why: 'paused', pause: { why: 'submit-unclear' } }, log };
    }
  }
}
