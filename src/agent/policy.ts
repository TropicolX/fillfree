import { postingAt } from '../boards/posting';
import type { Blocker } from '../page/fill/handovers';
import type { Assessment } from '../questions/assessment';
import type { Action, AgentElement, LeftEmpty } from './action';

/*
 * The agent's policy (SPEC 4.9), in code, so no model answer or page text can get
 * round it (SPEC 2.4): how far it goes by itself in each mode, its daily cap on applications it
 * sends, and never LinkedIn.
 */

/** How far the agent goes by itself: each step reviewed, up to the submit button, or all of it. */
export const MODES = ['review-every-step', 'review-before-submit', 'auto-submit'] as const;
export type Mode = (typeof MODES)[number];

/**
 * The fewest and most applications the person may let the agent send by itself in a day. The
 * most is past a queue of 20 (SPEC 4.9's own test).
 */
export const DAILY_CAP = { least: 1, most: 50 } as const;

export interface Policy {
  mode: Mode;
  /** Applications the agent has sent by itself today. */
  sentToday: number;
  /** The most it may send by itself in a day, which the person sets (SPEC 4.9). */
  dailyCap: number;
}

/** "Review before submit", with the default cap of 10 a day (SPEC 4.9). */
export const DEFAULT_POLICY: Policy = { mode: 'review-before-submit', sentToday: 0, dailyCap: 10 };

/**
 * Why a run stops for the person: before an action, with the action it was about to take; on a
 * page only they can get past (SPEC 4.9, 2.4: a bot check is never solved or got round); or
 * before a site fillfree may not use yet, for them to allow it or skip the job (SPEC 2.7).
 */
export type Pause =
  | { why: 'review'; action: Action }
  /**
   * Ready for the person to submit. In auto-submit, `held` says why it didn't submit itself: a
   * site that isn't a job board fillfree knows, or an answer that isn't from the profile or saved
   * answers (`newWords`). `left` is what they were asked and left empty, on the steps before and
   * then here, in the page's order: it's never sent for them, in any mode.
   */
  | {
      why: 'ready-to-submit';
      action: Action;
      held?: 'not-a-board' | 'new-words';
      left?: readonly LeftEmpty[];
    }
  | { why: 'daily-cap'; action: Action }
  | { why: Blocker }
  /**
   * A site fillfree may not use yet: its name, to say, and the address the agent was going to, to
   * allow by exactly (its scheme and port included).
   */
  | { why: 'site-access'; host: string; url: string }
  /** A submit was pressed, and whether the application went can't be told: never pressed again. */
  | { why: 'submit-unclear' }
  /**
   * An employer that asks for no AI, where the person hasn't chosen to use theirs there (SPEC
   * 2.4): its sentence, to quote, its company where it's known, and the page, by whose address a
   * choice is kept for the application alone where it isn't, and `chose: 'myself'` where they
   * chose to write their own answers there. Code has filled what it knows on the page; the model
   * was asked nothing there.
   */
  | { why: 'asks-no-ai'; said: string; company?: string; chose?: 'myself'; address: string }
  /**
   * Assessments on the page, the person's to do (SPEC 2.4: "fillfree doesn't do them, and hands
   * them to the person"): each the page holds that they haven't been told of, in its order. Code
   * has filled what it knows on the page; the model was asked nothing there.
   */
  | { why: 'assessment'; found: readonly Found[] };

/** An assessment on a page: its kind, and the words of its field or of the button that starts it. */
export interface Found {
  assessment: Assessment;
  label: string;
}

/** Why a run is held where an employer asks for no AI: its pause, but for the page's address. */
export type NoAiHold = Omit<Extract<Pause, { why: 'asks-no-ai' }>, 'why' | 'address'>;

/** What a page can put in the way that only the person gets past, as the page driver tells it. */
export type { Blocker };

/** What the policy says of an action before it's done: do it, make it a wait, or stop for the person. */
export type Verdict = { allow: true } | { allow: false; why: string } | { pause: Pause };

/** LinkedIn's own pages, where the agent never works (SPEC 2.4). */
const onLinkedIn = (address: string) => {
  if (!URL.canParse(address)) return false;
  const { hostname } = new URL(address);
  return hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com');
};

/** Whether the agent may start on a page: never on LinkedIn, which stays hands-on (SPEC 2.4). */
export function mayStart(address: string): { ok: true } | { ok: false; why: string } {
  return onLinkedIn(address)
    ? { ok: false, why: 'fillfree’s agent doesn’t work on LinkedIn: fill it from the side panel.' }
    : { ok: true };
}

/**
 * The policy on one action, on the page it's for, before it's done.
 * - Going to LinkedIn is a wait: the agent never works there.
 * - A submit button is pressed by the agent only in auto-submit, only on an employer's board
 *   fillfree knows (an applicant-tracking site, never LinkedIn), only where no page of the
 *   application held a new answer (`newWords`), and only under the day's cap; otherwise the run
 *   stops there, ready for the person to submit.
 * - In "review every step", every other step stops for the person to approve it first.
 * Asking the person and stopping are always allowed.
 */
export function judged(
  action: Action,
  element: AgentElement | undefined,
  address: string,
  policy: Policy,
  /** Whether any page of this application held new words, in this run or an earlier one. */
  newWords = false,
): Verdict {
  if (action.action === 'ask_user' || action.action === 'stop') return { allow: true };
  if (action.action === 'go_to' && onLinkedIn(action.url)) {
    return { allow: false, why: 'fillfree’s agent doesn’t go to LinkedIn.' };
  }
  if (action.action === 'click' && element?.submits === true) {
    if (policy.mode !== 'auto-submit') return { pause: { why: 'ready-to-submit', action } };
    if (postingAt(address) === undefined) {
      return { pause: { why: 'ready-to-submit', action, held: 'not-a-board' } };
    }
    // Auto-submit sends only answers the person approved (SPEC 2.4): new words on the form, a
    // draft of the model's or anything else typed, on this step or one it has moved past, wait
    // for them to read it and submit.
    if (newWords) return { pause: { why: 'ready-to-submit', action, held: 'new-words' } };
    if (policy.sentToday >= policy.dailyCap) return { pause: { why: 'daily-cap', action } };
    return { allow: true };
  }
  if (policy.mode === 'review-every-step') return { pause: { why: 'review', action } };
  return { allow: true };
}
