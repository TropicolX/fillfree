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
    codeFirst: (_, told) => {
      if (codeWent) return Promise.resolve(0);
      codeWent = true;
      const name = elements.find(({ id }) => id === 'e1');
      if (name) name.value = 'Alex';
      told?.({ topic: 'first-name', from: 'profile' });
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
const short = (event: RunEvent) => {
  if (event.is === 'code') return `code ${event.topic} from ${event.from}`;
  if (event.is === 'looking') return 'looking';
  if (event.is === 'stopped') return `stopped: ${event.reason}`;
  if (event.is === 'drafted' || event.is === 'picked') return `${event.is} ${String(event.filled)}`;
  const took = event.is === 'done' ? String(event.outcome.done) : '';
  return [event.is, event.action.action, event.element?.id ?? '-', took].filter(Boolean).join(' ');
};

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
    // Each wait on their AI is told once, whatever it's asked in it.
    expect(events.map(short)).toEqual([
      'code first-name from profile',
      'looking',
      'doing fill e2',
      'done fill e2 true',
      'doing fill e3',
      'done fill e3 false',
      'looking',
      'doing scroll -',
      'done scroll - true',
      'looking',
      'doing click e4',
      'done click e4 true',
      'looking',
    ]);
    expect(events[2]).toMatchObject({ element: { label: 'Why Northwind?' } });
  });

  it('writes what their stories cover once code has filled, before the model’s turn', async () => {
    const events: RunEvent[] = [];
    const page = application();
    let wrote = 0;
    // "Why Northwind?" written from what they told fillfree: new words, as the driver reads them.
    const drafted: AgentPage = {
      ...page,
      read: async () => {
        const shown = await page.read();
        return {
          ...shown,
          elements: shown.elements.map((each) =>
            each.id === 'e2' && wrote > 0
              ? { ...each, value: 'The routes.', newWords: true }
              : each,
          ),
        };
      },
      draftFirst: () => {
        wrote += 1;
        return Promise.resolve(wrote === 1 ? 1 : 0);
      },
    };
    const remembered = { newWords: false };
    const model = scriptedProvider([
      step({ action: 'fill', id: 'e3', value: 'Planning.' }),
      step({ action: 'stop', reason: 'Done.' }),
    ]);

    await runAgent({
      goal: GOAL,
      page: drafted,
      model,
      budget: BUDGET,
      remembered,
      onEvent: (event) => events.push(event),
    });

    expect(events.map(short).slice(0, 5)).toEqual([
      'code first-name from profile',
      'looking',
      'drafted 1',
      'looking',
      'doing fill e3',
    ]);
    expect(remembered.newWords).toBe(true);
  });

  it('picks the closed questions their resume answers before it writes, and both before the model’s turn', async () => {
    const events: RunEvent[] = [];
    const page = application();
    const order: string[] = [];
    let picked = 0;
    // A list picked from the resume: a new answer, as the driver reads it.
    const picking: AgentPage = {
      ...page,
      read: async () => {
        const shown = await page.read();
        return {
          ...shown,
          elements: [
            ...shown.elements,
            {
              id: 'e5',
              role: 'select',
              label: 'Which office?',
              ...(picked > 0 ? { value: 'Old Town', newWords: true } : {}),
            },
          ],
        };
      },
      pickFirst: (signal) => {
        expect(signal).toBeUndefined();
        order.push('pick');
        picked += 1;
        return Promise.resolve({ filled: picked === 1 ? 1 : 0, left: 0 });
      },
      draftFirst: () => {
        order.push('draft');
        return Promise.resolve(0);
      },
    };
    const remembered = { newWords: false };
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);

    await runAgent({
      goal: GOAL,
      page: picking,
      model,
      budget: BUDGET,
      remembered,
      onEvent: (event) => events.push(event),
    });

    expect(events.map(short)).toEqual([
      'code first-name from profile',
      'looking',
      'picked 1',
      'looking',
    ]);
    expect(order).toEqual(['pick', 'draft']);
    expect(remembered.newWords).toBe(true);
    expect(model.requests[0]?.messages[1]?.content).toContain(
      "fillfree chose 1 answer from the person's resume",
    );
  });

  it('shows the model a question their AI left as the person’s, though it filled nothing', async () => {
    const page = application();
    let left = false;
    const picking: AgentPage = {
      ...page,
      read: async () => {
        const shown = await page.read();
        return {
          ...shown,
          elements: [
            ...shown.elements,
            {
              id: 'e5',
              role: 'select',
              label: 'Which office?',
              ...(left ? { guarded: true } : {}),
            },
          ],
        };
      },
      pickFirst: () => {
        const now = left ? 0 : 1;
        left = true;
        return Promise.resolve({ filled: 0, left: now });
      },
    };
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);

    await runAgent({ goal: GOAL, page: picking, model, budget: BUDGET });

    expect(model.requests[0]?.messages[1]?.content).toContain(
      `e5 select "Which office?" (the person's)`,
    );
  });

  it('ends at the person’s stop while it picks, writing and asking nothing', async () => {
    const stop = new AbortController();
    let wrote = 0;
    const page: AgentPage = {
      ...application(),
      pickFirst: (signal) => {
        expect(signal).toBe(stop.signal);
        stop.abort();
        return Promise.resolve({ filled: 1, left: 0 });
      },
      draftFirst: () => {
        wrote += 1;
        return Promise.resolve(0);
      },
    };

    const run = await runAgent({
      goal: GOAL,
      page,
      model: scriptedProvider([step({ action: 'stop', reason: 'Done.' })]),
      budget: BUDGET,
      signal: stop.signal,
    });

    expect(run.ending).toEqual({ why: 'cancelled' });
    expect(wrote).toBe(0);
  });

  it('writes nothing where the employer asks for no AI and they haven’t chosen theirs', async () => {
    let asked = 0;
    const page: AgentPage = {
      ...application(),
      draftFirst: () => {
        asked += 1;
        return Promise.resolve(0);
      },
    };

    const run = await runAgent({
      goal: GOAL,
      page,
      model: scriptedProvider([]),
      budget: BUDGET,
      heldBy: () => Promise.resolve({ said: 'Please don’t use AI for this application.' }),
    });

    expect(run.ending).toMatchObject({ why: 'paused', pause: { why: 'asks-no-ai' } });
    expect(asked).toBe(0);
  });

  it('ends at the person’s stop while it writes, asking the model nothing', async () => {
    const stop = new AbortController();
    const page: AgentPage = {
      ...application(),
      draftFirst: (signal) => {
        expect(signal).toBe(stop.signal);
        stop.abort();
        return Promise.resolve(1);
      },
    };

    const run = await runAgent({
      goal: GOAL,
      page,
      model: scriptedProvider([step({ action: 'stop', reason: 'Done.' })]),
      budget: BUDGET,
      signal: stop.signal,
    });

    expect(run.ending).toEqual({ why: 'cancelled' });
    expect(run.log).toEqual([]);
  });

  it('stops once for what nothing asked before the start, and answers it when carried on', async () => {
    const asked = [
      { id: 'e2', words: 'Why Northwind?' },
      { id: 'e4', words: 'What do you hope to learn?' },
    ];
    const page = (): AgentPage => ({
      ...application(),
      stopsFor: () => Promise.resolve(asked),
    });
    const remembered = { newWords: false };

    const stopped = await runAgent({
      goal: GOAL,
      page: page(),
      model: scriptedProvider([]),
      budget: BUDGET,
      remembered,
    });

    // Both at the one stop, as the page has them.
    expect(stopped.ending).toEqual({ why: 'asked', ask: { fields: asked } });
    expect(remembered).toMatchObject({ askedOf: asked.map(({ words }) => words) });

    // Carried on: the run goes on to its model, as both were told of at the one stop.
    const carried = await runAgent({
      goal: GOAL,
      page: page(),
      model: scriptedProvider([step({ action: 'stop', reason: 'Done.' })]),
      budget: BUDGET,
      remembered,
    });
    expect(carried.ending).toEqual({ why: 'stopped', reason: 'Done.' });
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
