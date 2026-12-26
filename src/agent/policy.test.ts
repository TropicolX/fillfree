import { describe, expect, it } from 'vitest';
import type { Action, AgentElement } from './action';
import { DEFAULT_POLICY, judged, mayStart, type Policy } from './policy';

/* The agent's policy on made-up actions, in each of its modes (SPEC 4.9). */

const BOARD = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const OWN_SITE = 'https://careers.northwind.example/apply/4417702';
/** Boards fillfree reads jobs from, and sends none on. */
const READ_ONLY = [
  'https://northwind.recruitee.com/o/fleet-planner/c/new',
  'https://northwind.teamtailor.com/jobs/4417702/applications/new',
  'https://northwind.jobs.personio.de/job/2904417/apply',
];
const SUBMIT: AgentElement = {
  id: 'e9',
  role: 'button',
  label: 'Submit application',
  submits: true,
};
const NAME: AgentElement = { id: 'e1', role: 'text', label: 'First name' };
const press: Action = { action: 'click', id: 'e9' };
const fill: Action = { action: 'fill', id: 'e1', value: 'Alex' };
const auto = (more: Partial<Policy> = {}): Policy => ({
  ...DEFAULT_POLICY,
  mode: 'auto-submit',
  ...more,
});

describe('the agent’s policy', () => {
  it('never starts on LinkedIn, nor goes there', () => {
    expect(mayStart('https://www.linkedin.com/jobs/view/4100000000/')).toMatchObject({ ok: false });
    expect(mayStart(BOARD)).toEqual({ ok: true });
    expect(
      judged({ action: 'go_to', url: 'https://www.linkedin.com/jobs/' }, undefined, BOARD, auto()),
    ).toEqual({ allow: false, why: 'fillfree’s agent doesn’t go to LinkedIn.' });
  });

  it('stops before a submit button, ready for the person, unless it may submit by itself', () => {
    expect(judged(press, SUBMIT, BOARD, DEFAULT_POLICY)).toEqual({
      pause: { why: 'ready-to-submit', action: press },
    });
    expect(judged(press, SUBMIT, BOARD, { ...DEFAULT_POLICY, mode: 'review-every-step' })).toEqual({
      pause: { why: 'ready-to-submit', action: press },
    });
    // Auto-submit is for the boards fillfree sends on only, and under the day's cap.
    expect(judged(press, SUBMIT, BOARD, auto())).toEqual({ allow: true });
    for (const elsewhere of [OWN_SITE, ...READ_ONLY]) {
      expect(judged(press, SUBMIT, elsewhere, auto())).toEqual({
        pause: { why: 'ready-to-submit', action: press, held: 'not-a-board' },
      });
    }
    expect(judged(press, SUBMIT, BOARD, auto({ sentToday: 10, dailyCap: 10 }))).toEqual({
      pause: { why: 'daily-cap', action: press },
    });
  });

  it('holds a submit for the person in auto-submit where the application held new words', () => {
    expect(judged(press, SUBMIT, BOARD, auto(), false)).toEqual({ allow: true });
    expect(judged(press, SUBMIT, BOARD, auto(), true)).toEqual({
      pause: { why: 'ready-to-submit', action: press, held: 'new-words' },
    });
    // New words are no reason to stop anything but a submit.
    expect(judged(fill, NAME, BOARD, auto(), true)).toEqual({ allow: true });
  });

  it('stops before every step for the person to approve it, in "review every step"', () => {
    const review: Policy = { ...DEFAULT_POLICY, mode: 'review-every-step' };

    expect(judged(fill, NAME, BOARD, review)).toEqual({ pause: { why: 'review', action: fill } });
    expect(judged(fill, NAME, BOARD, DEFAULT_POLICY)).toEqual({ allow: true });
    // Asking the person, and stopping, are always allowed.
    expect(judged({ action: 'stop', reason: 'Done.' }, undefined, BOARD, review)).toEqual({
      allow: true,
    });
  });
});
