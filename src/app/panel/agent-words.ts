import { describeError } from '../../ai/error-messages';
import { ProviderError } from '../../ai/errors';
import type { Provider } from '../../ai/provider';
import type { ProviderRef } from '../../ai/providers';
import type { Action, AgentElement, LeftEmpty } from '../../agent/action';
import type { Ask, AskedField } from '../../agent/loop';
import type { Mode } from '../../agent/policy';
import { isSentOn } from '../../boards/posting';
import { oneLine } from '../../agent/view';
import { cutAtWord } from '../../lib/text';
import type { RunLine } from '../../agent/words';
import { ERRORS } from '../../errors/errors';
import { connectionNameInSentence } from '../settings/connection-name';
import type { AgentState, RunEnding } from './agent-run';
import { stoppedFor } from './assessment-words';
import type { Finish } from './run-words';

/*
 * What the side panel says of the auto-apply agent's run: where it is, how it
 * ended, and what's the person's to do next, in fillfree's voice (DESIGN 3: say what happened
 * and what happens next, short, warm and plain). Each is the status line screen readers hear as
 * the run changes. The model's own words show only where they're for the person, a question or
 * why it stopped, quoted, on one line; the harness's reasons stay inside it.
 */

/** The longest a question of the agent's is shown, in characters. */
const LONGEST = 160;

/** The model's own words, quoted on one line, at most `LONGEST` characters. */
export const quoted = (words: string) => `“${cutAtWord(oneLine(words), LONGEST)}”`;

/** A run the person stopped. */
const STOPPED = 'Stopped. Nothing more will be done.';

/** What a run does where it stops at the submit for the person. */
const STOPS = 'It fills what it knows, answers the rest with your AI, and stops before submitting.';

/**
 * Whether a run from this page sends by itself (SPEC 4.9): only in "Submit for me", and only on a
 * job board fillfree sends on (`judged`); anywhere else it stops at the submit.
 */
const sendsFrom = (mode: Mode, address: string | undefined): boolean =>
  mode === 'auto-submit' && address !== undefined && isSentOn(address);

/**
 * The agent's button, named for what it does from the page it's under (DESIGN 7, "The agent's
 * button, named for what it does"): it applies only where a run will send.
 */
export const applyName = (mode: Mode, address: string | undefined): string =>
  sendsFrom(mode, address) ? 'Apply with my AI' : 'Fill and answer with my AI';

/**
 * What the agent's button does from the page it's under, in the mode they chose (SPEC 4.9), for
 * the line under it until it's first pressed.
 */
export function applyCaption(mode: Mode, address: string | undefined): string {
  if (sendsFrom(mode, address))
    return 'It fills what it knows, answers the rest with your AI, and submits for you. If an answer isn’t from your profile or saved answers, it stops for you to check it first.';
  return mode === 'review-every-step'
    ? 'It fills what it knows, asks your OK before each step your AI takes, and stops before submitting.'
    : STOPS;
}

/**
 * What they were asked and left empty, as the run hands them the submit (DESIGN 6, "The end, read
 * from the form"): the one question, as the form words it, or how many.
 */
export function leftEmpty(first: string, count: number): string {
  const one = first === '' ? 'a question' : quoted(first);
  const left = count === 1 ? one : `${String(count)} questions`;
  return `You left ${left} empty. Check the form, then submit it yourself.`;
}

/**
 * After "Ready to submit.", what's theirs, and in "Submit for me", why it didn't go by itself, as
 * they chose it would: the board isn't one fillfree knows, an answer is new, or the day's limit.
 */
function readyNext(
  held: 'not-a-board' | 'new-words' | 'daily-cap' | undefined,
  left: readonly LeftEmpty[],
): string {
  const [first] = left;
  if (first !== undefined) return leftEmpty(first.words, left.length);
  switch (held) {
    case 'not-a-board':
      return 'fillfree only submits for you on job boards it knows, so check it, then submit it yourself.';
    case 'new-words':
      return 'An answer here isn’t from your profile or saved answers, so check it, then submit it yourself.';
    case 'daily-cap':
      return 'That’s today’s limit of applications fillfree sends for you, so check this one, then submit it yourself.';
    case undefined:
      return 'Check it, then submit it yourself.';
  }
}

const SENT: Finish = {
  done: 'Sent.',
  next: 'The page said it went through.',
  shown: { words: '', marked: 'sent.' },
};

/** At the submit, for the person to check and send. */
const ready = (
  held?: Parameters<typeof readyNext>[0],
  left: readonly LeftEmpty[] = [],
): Finish => ({
  done: 'Ready to submit.',
  next: readyNext(held, left),
  shown: { words: 'ready to ', marked: 'submit.' },
});

/** A finish's words as one line, as the status says them. */
const said = ({ done, next }: Finish) => `${done} ${next}`;

/**
 * Where a run is done with the page (DESIGN 7, "The finish"): stopped at the submit for the
 * person, or sent. Not where the model stopped by its own choice: there's no submit there to
 * press, so the form isn't done.
 */
export function agentFinishOf(state: AgentState): Finish | undefined {
  if (state.is !== 'ended') return undefined;
  const { ending } = state;
  if (ending.why === 'sent') return SENT;
  if (ending.why !== 'paused') return undefined;
  if (ending.pause.why === 'ready-to-submit') return ready(ending.pause.held, ending.pause.left);
  if (ending.pause.why === 'daily-cap') return ready('daily-cap');
  return undefined;
}

/** How a run ended, in a sentence or two: what happened, and what's the person's now. */
function endingWords(ending: RunEnding): string {
  switch (ending.why) {
    case 'stopped':
      // The model's own choice, on a page with no submit to press: the form isn't done, so the
      // panel never says it is. Its reason, quoted, and the page is theirs.
      return `It stopped, saying ${quoted(ending.reason)} Check the page before you submit it yourself.`;
    case 'sent':
      return said(SENT);
    case 'asked': {
      // The card names the fields; the line counts them. Words of the AI's are never put as the
      // form's (DESIGN 6, "The agent's stop for the person's answers").
      const { ask } = ending;
      if ('said' in ask) return 'Your AI stopped to ask you something.';
      const count = ask.fields.length;
      return count === 1
        ? 'It needs you for a question on the page.'
        : `It needs you for ${String(count)} questions on the page.`;
    }
    case 'stuck':
      return 'It got stuck, so it stopped. The rest is yours.';
    case 'budget':
      return 'It ran out of time on this one. The rest is yours.';
    case 'cancelled':
      return STOPPED;
    case 'refused':
      return 'fillfree doesn’t apply for you on LinkedIn. Fill it from here instead.';
    case 'not-allowed':
      return `You didn’t allow fillfree on ${ending.host}, so it stopped. Nothing was sent.`;
    case 'paused':
      switch (ending.pause.why) {
        case 'ready-to-submit':
          return said(ready(ending.pause.held, ending.pause.left));
        case 'daily-cap':
          return said(ready('daily-cap'));
        case 'review':
          return 'Waiting for your OK on the next step.';
        case 'bot-check':
          return 'There’s a check on the page only you can do. Do it, then carry on.';
        case 'account':
          return 'This site wants you to sign in or make an account. That’s yours to do.';
        case 'verify-email':
          return 'This site wants you to confirm your email first. Do that, then carry on.';
        case 'site-access':
          return `fillfree can’t work on ${ending.pause.host} yet. That’s your call.`;
        case 'submit-unclear':
          return 'fillfree pressed submit but can’t tell if it went. Check the page before you do anything else.';
        case 'asks-no-ai':
          return `${ending.pause.company ?? 'This employer'} asks you not to use AI, so fillfree stopped before asking yours.`;
        case 'assessment':
          return stoppedFor(ending.pause.found);
      }
  }
}

/** Why no AI of theirs can drive a page, and what to do about it. */
function noAiWords(why: Extract<AgentState, { is: 'no-ai' }>['why']): string {
  switch (why) {
    case 'none-connected':
      return 'Connect an AI first. fillfree answers the open questions with it.';
    case 'signed-out':
      return 'Your AI is signed out. Connect it again and fillfree can fill and answer with it.';
    case 'needs-stronger':
      return 'Your AI is for small tasks. Connect a stronger one and fillfree can fill and answer with it.';
    case 'needs-structured':
    case 'needs-search':
    case 'too-large':
      return 'None of your AIs can do this yet. Connect another one and fillfree can fill and answer with it.';
    case 'all-spent':
      return 'Your free AIs have used up today’s allowance. Connect another one, or try again once one comes back.';
  }
}

/** What a run that failed says, what happened then what to do, with its code where it has one. */
export interface Said {
  words: string;
  code?: string;
}

/**
 * How a run failed: its AI's failure as fillfree says it everywhere (`describeError`), by the
 * provider's name and with its code, and anything else as the run's own (`ERRORS.runStopped`). A
 * stop that cut its AI off is the person's, and says what their stop says.
 */
export function failedSaid(error: unknown, provider: ProviderRef | undefined): Said {
  if (!(error instanceof ProviderError) || provider === undefined) {
    const { words, code } = ERRORS.runStopped;
    return { words, code };
  }
  if (error.kind === 'cancelled') return { words: STOPPED };
  const { title, body, code } = describeError(error, provider);
  return { words: `${title}. ${body}`, ...(code === undefined ? {} : { code }) };
}

/**
 * The line where a run stopped for questions the panel asks on its own cards, in place of
 * `agentStatus`'s (DESIGN 6, "The agent's stop for the person's answers"): while a card asks, how
 * many it stopped on, not "on the page"; once none does, how many are still for the page
 * (`forPage`), or, with none, that the answers are in. None at any other stop.
 */
export function askedHereStatus(
  state: AgentState,
  forPage?: readonly AskedField[],
): string | undefined {
  if (state.is !== 'ended' || state.ending.why !== 'asked') return undefined;
  const { ask } = state.ending;
  if (!('fields' in ask)) return undefined;
  if (forPage?.length === 0) return 'Your answers are in.';
  const count = (forPage ?? ask.fields).length;
  const where = forPage === undefined ? '' : ' on the page';
  return count === 1
    ? `It needs you for a question${where}.`
    : `It needs you for ${String(count)} questions${where}.`;
}

/** Where the agent's run is, in a sentence, as the panel says it and screen readers hear it. */
export function agentStatus(state: AgentState): string {
  switch (state.is) {
    case 'ready':
      return 'fillfree can apply for you, up to the submit button.';
    case 'starting':
      return 'Getting ready.';
    case 'working':
      return 'Applying for you. Stop it at any time.';
    case 'ended':
      return endingWords(state.ending);
    case 'no-ai':
      return noAiWords(state.why);
    case 'failed':
      return state.said.words;
  }
}

/**
 * A hand-over's card: what it asks the person, the way on, the way back if any, and a line; and
 * where the run stopped for their answers, what it stopped for (`Ask`).
 */
export interface HandOver {
  question: string;
  ask?: Ask;
  /** Goes on: carries on, allows the site, or does the step reviewed. */
  go: string;
  /** Goes back to the form, where the person may also say no. */
  back?: string;
  caption: string;
}

/** The step a review stopped before, as the person would do it, by the element's label. */
function stepWords(action: Action, element: AgentElement | undefined): string {
  const named =
    element === undefined || oneLine(element.label) === '' ? 'a field' : quoted(element.label);
  switch (action.action) {
    case 'fill':
      return `Fill ${named} with ${quoted(action.value)}`;
    case 'fill_page':
      return `Fill ${String(action.fills.length)} fields on the page`;
    case 'click':
      return `Press ${element === undefined ? 'a button' : named}`;
    case 'scroll':
      return `Scroll ${action.direction}`;
    case 'go_to':
      return `Open ${URL.canParse(action.url) ? new URL(action.url).hostname : 'another page'}`;
    case 'ask_user':
    case 'stop':
      return 'Go on';
  }
}

const CARRY_ON = 'Carry on';
/** Said under "Carry on" where a run stopped for questions. */
const CARRIED_ON = 'fillfree goes on from where the page is now.';

/**
 * The card for a run that has stopped for the person, where there's something they can do and
 * then go on: nothing for a run that's under way, over for good, or ready for their own submit.
 * Where it stopped for questions the panel then asked on its own cards, `forPage` is those still
 * for the page (skipped, refused, or not asked in the panel): the card names them alone, and with
 * none, it only asks to go on.
 */
export function handOverOf(
  state: AgentState,
  forPage?: readonly AskedField[],
): HandOver | undefined {
  if (state.is !== 'ended') return undefined;
  const { ending } = state;
  if (ending.why === 'asked') {
    const [first, ...rest] = forPage ?? [];
    if (forPage !== undefined && 'fields' in ending.ask) {
      return first === undefined
        ? { question: 'Go on with the application?', go: CARRY_ON, caption: CARRIED_ON }
        : {
            question: `Answered ${rest.length === 0 ? 'it' : 'them'} on the page?`,
            go: CARRY_ON,
            caption: CARRIED_ON,
            ask: { fields: [first, ...rest] },
          };
    }
    const { ask } = ending;
    return {
      question:
        'said' in ask
          ? 'Done what it asks?'
          : `Answered ${ask.fields.length === 1 ? 'it' : 'them'} on the page?`,
      go: CARRY_ON,
      caption: CARRIED_ON,
      ask,
    };
  }
  if (ending.why !== 'paused') return undefined;
  const { pause } = ending;
  switch (pause.why) {
    case 'bot-check':
      return {
        question: 'Done the check on the page?',
        go: CARRY_ON,
        caption: 'fillfree never gets past these itself.',
      };
    case 'account':
      return {
        question: 'Signed in, or made your account?',
        go: CARRY_ON,
        caption: 'fillfree never signs in or makes an account for you.',
      };
    case 'verify-email':
      return {
        question: 'Confirmed your email?',
        go: CARRY_ON,
        caption: 'fillfree never opens your email.',
      };
    case 'site-access':
      return {
        question: `Allow fillfree on ${pause.host}?`,
        go: 'Allow it',
        back: 'Skip this job',
        caption: 'fillfree asks before it works on a new site.',
      };
    case 'review':
      return {
        question: `${stepWords(pause.action, ending.element)}?`,
        go: 'Do it',
        back: 'Stop here',
        caption: 'You check each step before fillfree does it.',
      };
    case 'asks-no-ai':
      // The panel's two choices, in its words (DESIGN 6), with the employer's own sentence.
      return {
        question: 'Use your AI here anyway?',
        go: 'Use my AI anyway',
        back: 'Write my own answers',
        caption: `“${pause.said}”${pause.company === undefined ? '' : ` fillfree remembers this for ${pause.company}.`}`,
      };
    case 'assessment': {
      // One card for every one the page holds (DESIGN 6, "An assessment"): no way to skip, as
      // one they leave is left by carrying on.
      const one = pause.found.length === 1;
      return {
        question: one ? 'Done it on the page?' : 'Done them on the page?',
        go: CARRY_ON,
        caption: `fillfree goes on with the rest, and never does ${one ? 'it' : 'these'} for you.`,
      };
    }
    case 'ready-to-submit':
    case 'daily-cap':
    case 'submit-unclear':
      return undefined;
  }
}

/** An AI as a sentence names it: "your Gemini key", "the free AI with OpenRouter". */
const aiName = ({ id, ref }: Pick<Provider, 'id' | 'ref'>) =>
  connectionNameInSentence({
    id,
    kind: ref.kind,
    ...(ref.label === undefined ? {} : { label: ref.label }),
  });

/**
 * The log's line as the work moves to another AI (SPEC 2.3: "shows which one is in use"): the one
 * it uses now, and the one used up, until `back` on the person's clock.
 */
export function movedLine(to: Provider, from: Provider, back: string): RunLine {
  const usedUp = aiName(from);
  return {
    icon: 'done',
    text: `Using ${aiName(to)}`,
    detail: `${usedUp.charAt(0).toUpperCase()}${usedUp.slice(1)} is used up until ${back}`,
  };
}
