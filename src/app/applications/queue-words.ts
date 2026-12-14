import { AI_STOPPED_THE_RUN } from '../../errors/ai';
import { ERRORS } from '../../errors/errors';
import type { QueueItem } from '../../queue/item';
import { quoted } from '../panel/agent-words';
import { named } from '../panel/assessment-words';

/*
 * What the Applications page says of each application in the agent's queue (SPEC 4.9): which
 * group it's in, and where it stands, in a sentence, in fillfree's voice (DESIGN 4:
 * what happened, and what's the person's now). The queue's row keeps the agent's word for why it
 * paused or ended; these are the panel's words for those (`agent-words.ts`), said of a job in a
 * list rather than the page beside the panel.
 */

/** The page's groups, in the order they're shown: what needs the person first. */
export const GROUPS = ['needs-you', 'ready', 'applying', 'next', 'done'] as const;
export type Group = (typeof GROUPS)[number];

/** Each group's heading. */
export const GROUP_TITLES: Readonly<Record<Group, string>> = {
  'needs-you': 'Needs you',
  ready: 'Ready to submit',
  applying: 'Applying now',
  next: 'Up next',
  done: 'Done',
};

/** Paused as ready for the person to submit: every answer is in. */
const READY = new Set(['ready-to-submit', 'daily-cap']);

/** Whether an application is in "Ready to submit": paused with every answer in. */
export const isReady = ({ state, why }: Pick<QueueItem, 'state' | 'why'>) =>
  state === 'paused' && READY.has(why ?? '');

/**
 * Whether an application waits for the person's own submit, which they say when they've sent:
 * one ready for it, or one whose answers they chose to write themselves (SPEC 2.4).
 */
export const readyToSend = (why: string | undefined) =>
  why !== undefined && (READY.has(why) || why === 'own-answers');

/** Why an application ended, in a word or two: sent, skipped by the person, or not the queue's. */
const ENDED = new Map([
  ['sent', 'Sent.'],
  ['you-sent', 'You sent it.'],
  ['skipped', 'Skipped.'],
  ['refused', 'Skipped. LinkedIn jobs stay hands-on.'],
]);

/** Paused where the person does their part on the page, then carries it on, as the panel has it. */
const CARRY_ON = new Set(['bot-check', 'account', 'verify-email', 'asked', 'assessment']);

/**
 * The way on with a paused application once the person has done their part, if any: "Carry on"
 * after a check, a sign-in, an email, a question only they could answer or an assessment (done or
 * left, as the side panel's card has it), and "Allow it" at a site fillfree may not use yet, as the
 * side panel's cards say them, and "Try again" where their AI failed or a submit couldn't be kept,
 * as its failures do. Not for one ready for their own submit, nor one whose run is over for good.
 */
export function wayOn(why: string | undefined): 'Carry on' | 'Try again' | 'Allow it' | undefined {
  if (why === undefined) return undefined;
  if (CARRY_ON.has(why)) return 'Carry on';
  if (why === 'site-access') return 'Allow it';
  return why.startsWith('ai-') || why === 'stopped-before-submit' ? 'Try again' : undefined;
}

/** A time on the person's clock, as the page shows it. */
/** A time on the person's clock, as the queue's rows and notifications say it: "01:00". */
export const clock = (at: number) => {
  const time = new Date(at);
  return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
};

/** Why a paused application needs the person, in a sentence. */
function pausedWords(
  why: string,
  { address, site, question, questions, byAi, noAi, assessments }: QueueItem,
): string {
  switch (why) {
    case 'ready-to-submit':
      return 'Every answer is in. Check it, then submit it yourself.';
    case 'daily-cap':
      return 'That’s today’s limit of applications fillfree sends for you. Check it, then submit it yourself.';
    case 'review':
      return 'Waiting for your OK on the next step.';
    case 'bot-check':
      return 'There’s a check on the page only you can do.';
    case 'account':
      return 'This site wants you to sign in or make an account.';
    case 'verify-email':
      return 'This site wants you to confirm your email first.';
    case 'site-access':
      return `Allow fillfree on ${new URL(site ?? address).host}?`;
    case 'submit-unclear':
      return 'fillfree pressed submit but can’t tell if it went. Check the page before you do anything else.';
    case 'stopped-before-submit':
      return 'fillfree stopped before submitting. Nothing was sent.';
    case 'asked':
      // The form's question where there's one, a count where there are more, and its AI's words
      // said to be its AI's, as a row has no card to put them under (DESIGN 6, "The agent's stop
      // for the person's answers"); a row from before it kept the question, without.
      if (question === undefined) return 'It has a question only you can answer.';
      if (byAi === true) return `Your AI asks: ${quoted(question)}`;
      return questions === undefined
        ? `It needs you for this: ${quoted(question)}`
        : `It needs you for ${String(questions)} questions on the page.`;
    case 'assessment': {
      // Each named, as the agent's card names them (DESIGN 6, "An assessment").
      const found = (assessments ?? []).map((assessment) => ({ assessment }));
      return found.length === 0
        ? 'It has a test or a task that’s yours to do.'
        : `It has ${named(found)}, which ${found.length === 1 ? 'is' : 'are'} yours to do.`;
    }
    case 'no-ai':
      return 'Connect an AI first. fillfree answers the open questions with it.';
    case 'asks-no-ai': {
      // As the agent's card says it, with the employer's own words (SPEC 2.4); the row asks.
      const said = noAi === undefined ? '' : ` ${quoted(noAi.said)}`;
      return `${noAi?.company ?? 'This employer'} asks you not to use AI, so fillfree stopped before asking yours.${said}`;
    }
    case 'own-answers':
      return `You chose to write your own answers for ${noAi?.company ?? 'this job'}. Finish them in its tab, then submit it yourself.`;
    case 'ai-auth':
      return 'Your AI turned fillfree down. Check it in Settings.';
    // The run failed on something that wasn't its AI: as the side panel says it, with its code.
    case 'ai-unknown':
      return ERRORS.runStopped.words;
    case 'stuck':
      return 'It got stuck, so it stopped. The rest is yours.';
    case 'budget':
      return 'It ran out of time on this one. The rest is yours.';
    case 'cancelled':
      return 'Stopped. Nothing more will be done.';
    default:
      return why.startsWith('ai-')
        ? AI_STOPPED_THE_RUN
        : 'It stopped before the end. Check the page.';
  }
}

/**
 * Which group an application is in, and what the page says of it, where that's more than its
 * group's heading says: nothing for one up next, or one being applied to as it should be.
 */
export function queueWords(item: QueueItem, now: number): { group: Group; words?: string } {
  switch (item.state) {
    case 'waiting':
      return { group: 'next' };
    case 'running':
      if (item.notBefore === undefined || item.notBefore <= now) return { group: 'applying' };
      // Waiting out a rate limit, counted on its row, or resting till a used-up free allowance
      // is back, which isn't (SPEC 4.9's "Running out").
      return {
        group: 'applying',
        words:
          item.limited === undefined
            ? `Your free AIs have used up today’s allowance. It carries on at ${clock(item.notBefore)}.`
            : `Your AI asked fillfree to slow down. It carries on at ${clock(item.notBefore)}.`,
      };
    case 'paused': {
      const why = item.why ?? '';
      return {
        group: READY.has(why) ? 'ready' : 'needs-you',
        words: pausedWords(why, item),
      };
    }
    case 'ended':
      return {
        group: 'done',
        // Which site, where it was skipped as the person didn't allow it (SPEC 2.7).
        words:
          item.why === 'not-allowed'
            ? `Skipped. You didn’t allow fillfree on ${new URL(item.site ?? item.address).host}.`
            : (ENDED.get(item.why ?? '') ?? 'Over.'),
      };
  }
}
