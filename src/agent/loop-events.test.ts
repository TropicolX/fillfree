import { describe, expect, it } from 'vitest';
import { scriptedProvider, type ScriptStep } from '../ai/scripted-provider';
import type { AgentElement } from './action';
import { runAgent, type AgentPage, type RunEvent } from './loop';

/* The agent's run telling what it does as it happens, for the person to watch. */

const ADDRESS = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const BUDGET = { turns: 10, ms: 60_000 };
const GOAL = 'Fill the application for Fleet Planner at Northwind up to its submit button.';
const step = (action: object): ScriptStep => ({ value: { step: action } });

/** A made-up page whose name code fills first, two open questions and a "Next". */
function application(): AgentPage {
  const elements: AgentElement[] = [
    { id: 'e1', role: 'text', label: 'First name' },
    { id: 'e2', role: 'longText', label: 'Why Northwind?' },
    { id: 'e3', role: 'longText', label: 'What do you hope to learn?' },
    { id: 'e4', role: 'button', label: 'Next' },
  ];
  let codeWent = false;
  return {
    read: () => Promise.resolve({ address: ADDRESS, elements: elements.map((e) => ({ ...e })) }),
    codeFirst: () => {
      if (codeWent) return Promise.resolve(0);
      codeWent = true;
      const name = elements.find(({ id }) => id === 'e1');
      if (name) name.value = 'Alex';
      return Promise.resolve(1);
    },
    click: () => Promise.resolve({ done: true }),
    fill: (id, value) => {
      const field = elements.find((each) => each.id === id);
      if (field) field.value = value;
      return Promise.resolve(
        id === 'e3' ? { done: false, why: 'the page did not take it' } : { done: true },
      );
    },
    scroll: () => Promise.resolve({ done: true }),
    goTo: () => Promise.resolve({ done: true }),
    sent: () => Promise.resolve('unknown'),
  };
}

/** An event in short: what it is, the action and its element's ID, and whether it took. */
const short = (event: RunEvent) =>
  event.is === 'code'
    ? `code ${String(event.filled)}`
    : [
        event.is,
        event.action.action,
        event.element?.id ?? '-',
        event.is === 'done' ? String(event.outcome.done) : '',
      ]
        .filter(Boolean)
        .join(' ');

describe('the agent’s run, as it happens', () => {
  it('tells what code filled, then each action as it begins and ends, a page’s fills one by one', async () => {
    const events: RunEvent[] = [];
    const model = scriptedProvider([
      step({
        action: 'fill_page',
        fills: [
          { id: 'e2', value: 'The routes.' },
          { id: 'e3', value: 'Planning.' },
          { id: 'e9', value: 'Anything' },
        ],
      }),
      step({ action: 'scroll', direction: 'down' }),
      step({ action: 'click', id: 'e4' }),
      step({ action: 'stop', reason: 'Done.' }),
    ]);

    await runAgent({
      goal: GOAL,
      page: application(),
      model,
      budget: BUDGET,
      onEvent: (event) => events.push(event),
    });

    // The fill code refused (an ID not on the page) is the model's to hear, not the person's.
    expect(events.map(short)).toEqual([
      'code 1',
      'doing fill e2',
      'done fill e2 true',
      'doing fill e3',
      'done fill e3 false',
      'doing scroll -',
      'done scroll - true',
      'doing click e4',
      'done click e4 true',
    ]);
    expect(events[1]).toMatchObject({ element: { label: 'Why Northwind?' } });
  });

  it('goes on as before when whoever is told fails', async () => {
    const model = scriptedProvider([
      step({ action: 'fill', id: 'e2', value: 'The routes.' }),
      step({ action: 'stop', reason: 'Done.' }),
    ]);

    const run = await runAgent({
      goal: GOAL,
      page: application(),
      model,
      budget: BUDGET,
      onEvent: () => {
        throw new Error('The panel has gone.');
      },
    });

    expect(run.ending).toEqual({ why: 'stopped', reason: 'Done.' });
    expect(run.log.map(({ action }) => action?.action)).toEqual(['fill', 'stop']);
  });
});

describe('the agent’s run, reviewing every step', () => {
  const REVIEW = { mode: 'review-every-step' as const, sentToday: 0, dailyCap: 10 };
  const answer = { action: 'fill' as const, id: 'e2', value: 'The routes.' };

  it('does the one action the person approved, once, and stops before the next for review', async () => {
    const model = scriptedProvider([step(answer), step({ action: 'click', id: 'e4' })]);

    const run = await runAgent({
      goal: GOAL,
      page: application(),
      model,
      budget: BUDGET,
      policy: REVIEW,
      approved: answer,
    });

    expect(run.log.map(({ action }) => action?.action)).toEqual(['fill', 'click']);
    expect(run.log[0]?.outcome).toEqual({ done: true });
    expect(run.ending).toEqual({
      why: 'paused',
      pause: { why: 'review', action: { action: 'click', id: 'e4' } },
      element: { id: 'e4', role: 'button', label: 'Next' },
    });
  });

  it('approves nothing but the very action approved', async () => {
    const model = scriptedProvider([step({ ...answer, value: 'Something else.' })]);

    const run = await runAgent({
      goal: GOAL,
      page: application(),
      model,
      budget: BUDGET,
      policy: REVIEW,
      approved: answer,
    });

    expect(run.ending).toMatchObject({ why: 'paused', pause: { why: 'review' } });
    expect(run.log[0]?.outcome).toBeUndefined();
  });
});
