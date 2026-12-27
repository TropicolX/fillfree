import { describe, expect, it } from 'vitest';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import type { Puts } from '../../agent/driver';
import type { AddedEntry } from '../../engine/in-turn';
import type { AgentElement } from '../../agent/action';
import type { AgentPage } from '../../agent/loop';
import type { SiteName } from '../../report/report';
import { agentPanel, countWhenPut, holdWhenAsked, lookWhenOver } from './agent-panel';
import type { AgentServices } from './agent-run';

/* The agent's run as the side panel holds it: one at a time, from the press to back again. */

const step = (action: object): ScriptStep => ({ value: { step: action } });

/** A job on a board, where a run may send. */
const BOARD = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';

/** A page with nothing on it, which a held press can keep busy. */
const blank = (): AgentPage => ({
  read: () => Promise.resolve({ address: 'https://jobs.lever.co/a/b/apply', elements: [] }),
  codeFirst: () => Promise.resolve(0),
  click: () => Promise.resolve({ done: true }),
  fill: () => Promise.resolve({ done: true }),
  scroll: () => Promise.resolve({ done: true }),
  goTo: () => Promise.resolve({ done: true }),
  sent: () => Promise.resolve('unknown'),
});

/** Services whose model plays these steps, with each tab a run was made for kept. */
function servicesFor(steps: ScriptStep[], tabs: number[], sites: (SiteName | undefined)[] = []) {
  const model = scriptedProvider(steps);
  return (tabId: number, _title: string, site?: SiteName): AgentServices => {
    tabs.push(tabId);
    sites.push(site);
    return {
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: blank,
      mayUse: () => Promise.resolve(true),
    };
  };
}

describe('the agent’s run in the side panel', () => {
  it('runs on the application pressed for, then goes back to the form', async () => {
    const tabs: number[] = [];
    const panel = agentPanel(servicesFor([step({ action: 'stop', reason: 'Done.' })], tabs));
    const seen: string[] = [];
    panel.subscribe(() => seen.push(panel.shown().state.is));

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    panel.back();

    expect(tabs).toEqual([7]);
    // At work, and again as it waits on their AI.
    expect(seen).toEqual(['starting', 'working', 'working', 'ended', 'ready']);
    expect(panel.shown()).toEqual({ state: { is: 'ready' }, title: '' });
  });

  // SPEC 2.7: a no to the site skips the job.
  it('ends the run where it stopped at a site the person said no to', async () => {
    const url = 'https://careers.northwind.example/apply';
    const given = servicesFor([step({ action: 'go_to', url })], []);
    const panel = agentPanel((tabId, title) => ({
      ...given(tabId, title),
      mayUse: () => Promise.resolve(false),
    }));

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    panel.notAllowed();

    expect(panel.shown().state).toMatchObject({
      is: 'ended',
      ending: { why: 'not-allowed', host: 'careers.northwind.example' },
    });
  });

  it('keeps the site it was pressed on for a report and its runs’ counts, through a run and the next press of again', async () => {
    const tabs: number[] = [];
    const sites: (SiteName | undefined)[] = [];
    const panel = agentPanel(
      servicesFor(
        [step({ action: 'stop', reason: 'Done.' }), step({ action: 'stop', reason: 'Done.' })],
        tabs,
        sites,
      ),
    );

    const named = { site: 'Lever', company: 'Practice Studio', job: 'Harbour Pilot' };
    panel.apply(7, 'Practice Studio - Harbour Pilot', 'Lever', 'Practice Studio', 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.shown()).toMatchObject(named);
    panel.again();
    await expect.poll(() => tabs).toEqual([7, 7]);
    expect(panel.shown()).toMatchObject(named);
    // Each run's services are on the site, so the day's totals count it there.
    expect(sites).toEqual(['Lever', 'Lever']);
  });

  it('runs one at a time: a press while one works, or back, does nothing; again runs the same one', async () => {
    const tabs: number[] = [];
    const panel = agentPanel(
      servicesFor(
        [step({ action: 'stop', reason: 'Done.' }), step({ action: 'stop', reason: 'Done.' })],
        tabs,
      ),
    );

    panel.apply(7, 'Harbour Pilot');
    panel.apply(9, 'Deck Hand');
    panel.back();
    expect(panel.shown()).toMatchObject({ state: { is: 'starting' }, title: 'Harbour Pilot' });
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    panel.again();
    await expect.poll(() => tabs.length).toBe(2);
    await expect.poll(() => panel.shown().state.is).toBe('ended');

    expect(tabs).toEqual([7, 7]);
    expect(panel.shown().title).toBe('Harbour Pilot');
  });

  it('carries on after a review with the person’s OK on that one step, then reviews the next', async () => {
    const filled: string[] = [];
    const page: AgentPage = {
      ...blank(),
      read: () =>
        Promise.resolve({
          address: 'https://jobs.lever.co/a/b/apply',
          elements: [
            { id: 'e2', role: 'longText', label: 'Why Northwind?' },
            { id: 'e4', role: 'button', label: 'Next' },
          ],
        }),
      fill: (_id, value) => {
        filled.push(value);
        return Promise.resolve({ done: true });
      },
    };
    const answer = { action: 'fill', id: 'e2', value: 'The routes.' };
    const model = scriptedProvider([
      step(answer),
      step(answer),
      step({ action: 'click', id: 'e4' }),
    ]);
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => page,
      mayUse: () => Promise.resolve(true),
      policy: () => Promise.resolve({ mode: 'review-every-step', sentToday: 0, dailyCap: 10 }),
    }));

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(filled).toEqual([]);
    panel.carryOn();
    await expect.poll(() => filled).toEqual(['The routes.']);
    await expect.poll(() => panel.shown().state.is).toBe('ended');

    expect(panel.shown().state).toMatchObject({
      ending: { why: 'paused', pause: { why: 'review', action: { action: 'click', id: 'e4' } } },
    });
  });

  it('carries on past the assessments it stopped for, done or left, as the tab remembers them (DESIGN 6)', async () => {
    const found = [{ assessment: 'timed', label: 'Start the 30-minute test' }] as const;
    const page: AgentPage = {
      ...blank(),
      read: async () => ({ ...(await blank().read()), assessments: found }),
    };
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => page,
      mayUse: () => Promise.resolve(true),
    }));

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.shown().state).toMatchObject({
      ending: { why: 'paused', pause: { why: 'assessment', found } },
    });
    expect(model.requests).toHaveLength(0);
    panel.carryOn();
    await expect.poll(() => model.requests.length).toBe(1);
    await expect.poll(() => panel.shown().state.is).toBe('ended');

    expect(panel.shown().state).toMatchObject({ ending: { why: 'stopped', reason: 'Done.' } });
  });

  it('never asks again what they left empty as it carries on, and may from a fresh start (DESIGN 6)', async () => {
    const words = 'Notice period';
    let asks = words;
    let pressing = false;
    const page: AgentPage = {
      ...blank(),
      read: async () => {
        // A press as a run is on starts nothing, and takes nothing from what it remembers.
        if (pressing) panel.apply(7, 'Harbour Pilot');
        return {
          ...(await blank().read()),
          elements: [
            { id: 'e1', role: 'text', label: asks, required: true },
            { id: 'e2', role: 'button', label: 'Submit application', submits: true },
          ],
        };
      },
    };
    const stop = step({ action: 'stop', reason: 'Done.' });
    const model = scriptedProvider([stop, stop, stop, stop, stop, stop]);
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => page,
      mayUse: () => Promise.resolve(true),
    }));
    const over = async (requests: number) => {
      await expect.poll(() => model.requests.length).toBe(requests);
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      const { state } = panel.shown();
      return state.is === 'ended' ? state.ending : undefined;
    };

    panel.apply(7, 'Harbour Pilot');
    expect(await over(1)).toMatchObject({ why: 'asked', ask: { fields: [{ id: 'e1', words }] } });
    pressing = true;
    panel.carryOn();
    expect(await over(2)).toMatchObject({
      why: 'paused',
      pause: { why: 'ready-to-submit', left: [{ id: 'e1', words }] },
    });
    pressing = false;
    panel.back();
    panel.apply(7, 'Harbour Pilot');
    expect(await over(3)).toMatchObject({ why: 'asked' });
    // Nor does a fresh start on the form's next step say what was left empty before it.
    panel.carryOn();
    expect(await over(4)).toMatchObject({ why: 'paused' });
    panel.back();
    asks = 'City';
    panel.apply(7, 'Harbour Pilot');
    expect(await over(5)).toMatchObject({ why: 'asked' });
    panel.carryOn();
    expect(await over(6)).toMatchObject({ pause: { left: [{ id: 'e1', words: 'City' }] } });
  });

  it('never sends one started afresh past a step with a question they left empty', async () => {
    const submit = { id: 'e9', role: 'button', label: 'Submit application', submits: true };
    const place: AgentElement = { id: 'e2', role: 'text', label: 'City', required: true };
    const next = { id: 'e8', role: 'button', label: 'Next' };
    let elements: AgentElement[] = [place, next];
    const presses = step({ action: 'click', id: 'e9' });
    const model = scriptedProvider([
      step({ action: 'ask_user', ids: ['e2'], question: 'Where?' }),
      step({ action: 'stop', reason: 'Done.' }),
      presses,
      presses,
    ]);
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => ({
        ...blank(),
        read: () => Promise.resolve({ address: BOARD, elements }),
        sent: () => Promise.resolve('sent'),
      }),
      mayUse: () => Promise.resolve(true),
      policy: () => Promise.resolve({ mode: 'auto-submit', sentToday: 0, dailyCap: 10 }),
    }));
    const over = async (requests: number) => {
      await expect.poll(() => model.requests.length).toBe(requests);
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      const { state } = panel.shown();
      return state.is === 'ended' ? state.ending : undefined;
    };

    panel.apply(7, 'Harbour Pilot');
    expect(await over(1)).toMatchObject({ why: 'asked' });
    panel.carryOn();
    expect(await over(2)).toMatchObject({ why: 'stopped' });
    panel.back();
    elements = [submit];
    panel.apply(7, 'Harbour Pilot');
    expect(await over(3)).toMatchObject({ why: 'paused', pause: { why: 'ready-to-submit' } });

    // Read again with it answered, the application goes as they chose it would.
    panel.back();
    elements = [{ ...place, value: 'Oslo' }, submit];
    panel.apply(7, 'Harbour Pilot');
    expect(await over(4)).toEqual({ why: 'sent' });
  });

  it('rings the fields a stop is for while its card shows, in the frame the form was found in, shows each, and rings none once it goes (DESIGN 6)', async () => {
    const page: AgentPage = {
      ...blank(),
      read: () =>
        Promise.resolve({
          address: 'https://jobs.lever.co/a/b/apply',
          elements: [
            { id: 'e2', role: 'text', label: 'Current (or most recent) company' },
            { id: 'e5', role: 'text', label: 'Why Coastal Crossings?' },
          ],
        }),
    };
    const model = scriptedProvider([
      step({ action: 'ask_user', ids: ['e5', 'e2'], question: 'Where do you work now?' }),
      step({ action: 'ask_user', ids: [], question: 'Which of your two portfolios?' }),
    ]);
    const found: { frame?: string } = {};
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => page,
      mayUse: () => Promise.resolve(true),
      frame: () => found.frame,
      show: (id) => Promise.resolve(id === 'e5'),
    }));

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    // Where no form was found, there's no frame to ring them in.
    expect(panel.asked()).toBeUndefined();
    found.frame = 'board-form';
    expect(panel.asked()).toEqual({ tabId: 7, frame: 'board-form', ids: ['e2', 'e5'] });
    // "Show me" goes to the run's page.
    expect(await panel.show('e5')).toBe(true);
    expect(await panel.show('e2')).toBe(false);
    // Its AI's own words name no field to ring.
    panel.carryOn();
    await expect.poll(() => model.requests.length).toBe(2);
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.shown().state).toMatchObject({
      ending: { why: 'asked', ask: { said: 'Which of your two portfolios?' } },
    });
    expect(panel.asked()).toBeUndefined();
    panel.back();
    expect(panel.asked()).toBeUndefined();
  });

  it('is over at the form’s submit once they’ve dealt with what it stopped on, and marks it there (DESIGN 6)', async () => {
    const fields = [
      { id: 'e1', role: 'text', label: 'Notice period', required: true },
      { id: 'e2', role: 'text', label: 'City', required: true },
    ];
    const submit = { id: 'e9', role: 'button', label: 'Submit application', submits: true };
    const page = (...elements: AgentElement[]): AgentPage => ({
      ...blank(),
      read: () => Promise.resolve({ address: 'https://jobs.lever.co/a/b/apply', elements }),
      codeFirst: (_, told) => {
        told?.({ topic: 'first-name', from: 'profile' });
        return Promise.resolve(1);
      },
    });
    const asks = step({ action: 'ask_user', ids: ['e1', 'e2'], question: 'Where, and when?' });
    const counted: string[] = [];
    const over = async (more: Partial<ReturnType<Parameters<typeof agentPanel>[0]>> = {}) => {
      const panel = agentPanel(() => ({
        route: () => Promise.resolve({ ok: true, provider: scriptedProvider([asks]) }),
        answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
        page: () => page(...fields, submit),
        mayUse: () => Promise.resolve(true),
        frame: () => 'board',
        totals: {
          count: (what) => {
            counted.push(what);
            return Promise.resolve();
          },
        },
        ...more,
      }));
      panel.apply(7, 'Harbour Pilot');
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      return panel;
    };
    const overAs = (panel: Awaited<ReturnType<typeof over>>) => {
      const { state } = panel.shown();
      if (state.is !== 'ended') throw new Error('The run isn’t over.');
      return state;
    };
    const finishes = () => counted.filter((what) => what.startsWith('fills finished'));
    const click = { action: 'click', id: 'e9' };

    const panel = await over();
    expect(panel.shown().state).toMatchObject({ ending: { why: 'asked' } });
    expect(panel.ready()).toBeUndefined();
    expect(finishes()).toEqual([]);
    const { lines } = overAs(panel);
    expect(lines).not.toEqual([]);
    await panel.dealtWith([{ words: 'Which days?' }, { id: 'e2', words: 'City' }]);

    expect(panel.shown().state).toMatchObject({
      is: 'ended',
      ending: {
        why: 'paused',
        pause: {
          why: 'ready-to-submit',
          action: click,
          left: [{ words: 'Which days?' }, { id: 'e2', words: 'City' }],
        },
        element: submit,
      },
      // What the run did is still told.
      lines,
    });
    // The submit's marked theirs, and what they left on this page ringed; no question's asked.
    expect(panel.ready()).toEqual({ tabId: 7, frame: 'board', ids: ['e2'], onward: true });
    expect(panel.asked()).toBeUndefined();
    expect(finishes()).toEqual(['fills finished: another site']);
    // Over once: nothing ends it again.
    await panel.dealtWith([]);
    expect(finishes()).toHaveLength(1);
    panel.back();
    expect(panel.ready()).toBeUndefined();

    // With all of it answered, nothing's named; and what else holds the submit back is said.
    const all = await over();
    await all.dealtWith([]);
    expect(all.shown().state).toMatchObject({
      ending: { pause: { why: 'ready-to-submit', action: click } },
    });
    expect(all.ready()).toMatchObject({ ids: [], onward: true });
    const capped = await over({
      policy: () => Promise.resolve({ mode: 'auto-submit', sentToday: 10, dailyCap: 10 }),
    });
    await capped.dealtWith([]);
    expect(capped.shown().state).toMatchObject({ ending: { pause: { why: 'daily-cap' } } });
    expect(capped.ready()).toMatchObject({ ids: [], onward: true });
    // Where no form was found, there's no frame to mark it in.
    const nowhere = await over({ frame: () => undefined });
    await nowhere.dealtWith([]);
    expect(nowhere.shown().state).toMatchObject({ ending: { why: 'paused' } });
    expect(nowhere.ready()).toBeUndefined();

    // Stopped for another reason, there's no submit to mark.
    const checked = await over({
      page: () => ({
        ...page(...fields, submit),
        read: () =>
          Promise.resolve({
            address: 'https://jobs.lever.co/a/b/apply',
            elements: [submit],
            blocker: 'bot-check' as const,
          }),
      }),
    });
    expect(checked.shown().state).toMatchObject({ ending: { pause: { why: 'bot-check' } } });
    expect(checked.ready()).toBeUndefined();

    // A stop on a step before the last isn't at the submit: it stays the person's to go on from.
    const earlier = await over({
      page: () => page(...fields, { id: 'e8', role: 'button', label: 'Next' }),
    });
    await earlier.dealtWith([]);
    expect(earlier.shown().state).toMatchObject({ ending: { why: 'asked' } });
    expect(earlier.ready()).toBeUndefined();
  });

  it('keeps filling at their word, and goes on so till it’s started afresh, as one fill', async () => {
    const submit = { id: 'e9', role: 'button', label: 'Submit application', submits: true };
    const elements: AgentElement[] = [{ id: 'e1', role: 'text', label: 'Portfolio link' }, submit];
    const stop = step({ action: 'stop', reason: 'Done.' });
    const model = scriptedProvider([stop, stop, stop, stop, stop]);
    const counted: string[] = [];
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => ({ ...blank(), read: () => Promise.resolve({ address: BOARD, elements }) }),
      mayUse: () => Promise.resolve(true),
      totals: {
        count: (what) => {
          counted.push(what);
          return Promise.resolve();
        },
      },
    }));
    const over = async (requests: number) => {
      await expect.poll(() => model.requests.length).toBe(requests);
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      return panel.shown();
    };
    const goal = () => JSON.stringify(model.requests.at(-1)?.messages);
    const READY = { ending: { pause: { why: 'ready-to-submit' } } };
    const ONE = ['fills started: another site', 'fills finished: another site'];
    const fills = () => counted.filter((what) => what.startsWith('fills '));

    // The form can do without the link, so the run is over without it.
    panel.apply(7, 'Harbour Pilot');
    const first = await over(1);
    expect(first).toMatchObject({ state: READY });
    expect(first).not.toHaveProperty('every');
    expect(goal()).not.toContain('optional fields too');
    expect(fills()).toEqual(ONE);

    panel.carryOn(true);
    expect(await over(2)).toMatchObject({
      every: true,
      state: { ending: { why: 'asked', ask: { fields: [{ id: 'e1' }] } } },
    });
    expect(goal()).toContain('its optional fields too');
    // Another came up with their answer: they asked for that too, so it's not over.
    elements.unshift({ id: 'e2', role: 'text', label: 'Which of them is yours?' });
    await panel.dealtWith([]);
    expect(panel.shown().state).toMatchObject({ ending: { why: 'asked' } });
    panel.carryOn();
    expect(await over(3)).toMatchObject({
      every: true,
      state: { ending: { why: 'asked', ask: { fields: [{ id: 'e2' }] } } },
    });
    await panel.dealtWith([]);
    expect(panel.shown().state).toMatchObject(READY);
    panel.carryOn();
    expect(await over(4)).toMatchObject({ every: true, state: READY });
    // The fill was counted as it first came to the form's end.
    expect(fills()).toEqual(ONE);

    panel.back();
    panel.apply(7, 'Harbour Pilot');
    const afresh = await over(5);
    expect(afresh).toMatchObject({ state: READY });
    expect(afresh).not.toHaveProperty('every');
  });

  it('says what’s left as the page has it once they’ve dealt with the last, with nothing to press meanwhile', async () => {
    const submit = { id: 'e9', role: 'button', label: 'Submit application', submits: true };
    const place: AgentElement = { id: 'e2', role: 'text', label: 'City' };
    const notice: AgentElement = { id: 'e1', role: 'text', label: 'Notice period' };
    const asks = step({ action: 'ask_user', ids: ['e1', 'e2'], question: 'Where, and when?' });
    const stop = step({ action: 'stop', reason: 'Done.' });
    const skipped = [
      { words: 'Which days?' },
      { id: 'e1', words: 'Notice period' },
      { id: 'e2', words: 'City' },
    ];
    /** The run stopped on both, and how the page reads once they've skipped them. */
    const over = async (then: () => ReturnType<AgentPage['read']>, mode?: 'auto-submit') => {
      let asked = false;
      const panel = agentPanel(() => ({
        route: () => Promise.resolve({ ok: true, provider: scriptedProvider([asks, stop]) }),
        answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
        page: () => ({
          ...blank(),
          read: () =>
            asked ? then() : Promise.resolve({ address: BOARD, elements: [notice, place, submit] }),
        }),
        mayUse: () => Promise.resolve(true),
        ...(mode === undefined
          ? {}
          : { policy: () => Promise.resolve({ mode, sentToday: 0, dailyCap: 10 }) }),
      }));
      panel.apply(7, 'Harbour Pilot');
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      asked = true;
      return panel;
    };
    const answered = (...ids: string[]) =>
      Promise.resolve({
        address: BOARD,
        elements: [notice, place, submit].map((each) =>
          ids.includes(each.id) ? { ...each, value: 'Said' } : each,
        ),
      });

    // The city answered on the page itself, and skipped on its card: it isn't empty.
    const one = await over(() => answered('e2'));
    const closing = one.dealtWith(skipped);
    expect(one.shown().state).toMatchObject({ closing: true, ending: { why: 'asked' } });
    const twice = one.dealtWith([]);
    await Promise.all([closing, twice]);
    const { state } = one.shown();
    expect(state).toMatchObject({ ending: { pause: { left: skipped.slice(0, 2) } } });
    expect(state).not.toHaveProperty('closing');

    // The page gone, or not answering: what they skipped is all there is to go by.
    const gone = await over(() => Promise.reject(new Error('The tab has gone.')));
    await gone.dealtWith(skipped);
    expect(gone.shown().state).toMatchObject({ ending: { pause: { left: skipped } } });

    // Every one answered there, and the mode sends: "Carry on" is theirs to press, as it was.
    const sends = await over(() => answered('e1', 'e2'), 'auto-submit');
    const before = sends.shown().state;
    await sends.dealtWith(skipped.slice(1));
    expect(sends.shown().state).toBe(before);

    // Something came up with what they answered on the page, or its submit can't be pressed now:
    // the stop stands, for the run to go on from. Not for one the form doesn't need.
    const more: AgentElement = { id: 'e5', role: 'text', label: 'Which team?' };
    for (const [what, stands] of [
      [[submit, { ...more, required: true }], true],
      [[submit, { ...more, theirs: true }], true],
      [[{ ...submit, locked: true }], true],
      [[], true],
      [[submit, more], false],
    ] as const) {
      const came = await over(() =>
        Promise.resolve({ address: BOARD, elements: [notice, place, ...what] }),
      );
      const stop = came.shown().state;
      await came.dealtWith(skipped);
      if (stands) expect(came.shown().state).toBe(stop);
      else expect(came.shown().state).toMatchObject({ ending: { pause: { left: skipped } } });
    }
    // Nor with an assessment on it that they weren't told of, or a bot check: carried on, the run
    // tells them.
    const start = { id: 'e7', role: 'button', label: 'Start the timed test', assessment: true };
    for (const came of [
      { assessments: [{ assessment: 'timed', label: start.label }] },
      { blocker: 'bot-check' },
    ] as const) {
      const held = await over(() =>
        Promise.resolve({ address: BOARD, elements: [notice, place, start, submit], ...came }),
      );
      const stop = held.shown().state;
      await held.dealtWith(skipped);
      expect(held.shown().state).toBe(stop);
    }

    // Gone back to the form meanwhile, it stays there.
    let reads: () => void = () => undefined;
    const slow = await over(
      () =>
        new Promise((read) => {
          reads = () => {
            void answered().then(read);
          };
        }),
    );
    const late = slow.dealtWith(skipped);
    slow.back();
    reads();
    await late;
    expect(slow.shown().state).toEqual({ is: 'ready' });
    // Nor over a run they've started since.
    const next = await over(
      () =>
        new Promise((read) => {
          reads = () => {
            void answered().then(read);
          };
        }),
    );
    const overtaken = next.dealtWith(skipped);
    const endsIt = reads;
    next.carryOn();
    endsIt();
    await overtaken;
    expect(next.shown().state).toMatchObject({ is: 'working' });
  });

  it('holds the form a stop is for its questions while it stands, and lets it go however it ends (DESIGN 6)', async () => {
    const page: AgentPage = {
      ...blank(),
      read: () =>
        Promise.resolve({
          address: 'https://jobs.lever.co/a/b/apply',
          elements: [{ id: 'e5', role: 'text', label: 'Why Coastal Crossings?' }],
        }),
    };
    const model = scriptedProvider([
      step({ action: 'ask_user', ids: ['e5'], question: 'Why this company?' }),
      step({ action: 'stop', reason: 'Done.' }),
    ]);
    const panel = agentPanel(() => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => page,
      mayUse: () => Promise.resolve(true),
      frame: () => 'board-form',
    }));
    const holds: unknown[] = [];
    holdWhenAsked(panel, (at) => {
      holds.push(at);
    });
    expect(holds).toEqual([undefined]);

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(holds.at(-1)).toEqual({ tabId: 7, frame: 'board-form', ids: ['e5'] });
    // Carried on, it's let go as the run goes on, and stays so once it's over another way.
    panel.carryOn();
    expect(holds.at(-1)).toBeUndefined();
    await expect.poll(() => panel.shown().state).toMatchObject({ ending: { why: 'stopped' } });
    expect(holds.at(-1)).toBeUndefined();
  });

  it('remembers new words in a tab through its runs, retitled or come back to, and keeps each tab’s apart', async () => {
    const job = (id: number) => `https://job-boards.greenhouse.io/northwind/jobs/${String(id)}`;
    // Tab 7's form drafts an answer on its first step; tab 9's is on its last, with none.
    const steps = new Map([
      [7, 1],
      [9, 2],
    ]);
    const pageIn = (tabId: number): AgentPage => ({
      ...blank(),
      read: () =>
        Promise.resolve({
          address: job(tabId),
          elements:
            steps.get(tabId) === 1
              ? [
                  {
                    id: 'e1',
                    role: 'longText',
                    label: 'Why?',
                    value: 'The routes.',
                    newWords: true,
                  },
                  { id: 'e2', role: 'button', label: 'Next' },
                ]
              : [{ id: 'e9', role: 'button', label: 'Submit application', submits: true }],
        }),
      click: (id) => {
        if (id === 'e2') steps.set(tabId, 2);
        return Promise.resolve({ done: true });
      },
      sent: () => Promise.resolve('sent'),
    });
    const model = scriptedProvider([
      step({ action: 'click', id: 'e2' }),
      step({ action: 'ask_user', ids: [], question: 'Which office?' }),
      step({ action: 'click', id: 'e9' }),
      step({ action: 'click', id: 'e9' }),
      step({ action: 'click', id: 'e9' }),
    ]);
    const panel = agentPanel((tabId) => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => pageIn(tabId),
      mayUse: () => Promise.resolve(true),
      policy: () => Promise.resolve({ mode: 'auto-submit', sentToday: 0, dailyCap: 10 }),
    }));
    const ended = async (left: number) => {
      await expect.poll(() => model.remaining()).toBe(left);
      await expect.poll(() => panel.shown().state.is).toBe('ended');
      const { state } = panel.shown();
      return state.is === 'ended' ? state.ending : undefined;
    };
    const held = { why: 'paused', pause: { why: 'ready-to-submit' } };

    panel.apply(7, 'Harbour Pilot');
    expect(await ended(3)).toMatchObject({ why: 'asked' });
    panel.carryOn();
    expect(await ended(2)).toMatchObject(held);
    // Another tab's application, with nothing drafted: it goes.
    panel.apply(9, 'Deck Hand');
    expect(await ended(1)).toEqual({ why: 'sent' });
    // Back to tab 7, its page retitled on its last step: the draft a step behind still holds it.
    panel.apply(7, 'Harbour Pilot: step 3 of 3');

    expect(await ended(0)).toMatchObject(held);
  });

  it('says what the runs put into a page once one is over, for the panel to count (DESIGN 7)', async () => {
    const address = 'https://jobs.lever.co/a/b/apply';
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);
    const panel = agentPanel((_tabId, _title, _site, puts) => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => ({
        ...blank(),
        codeFirst: () => {
          puts.address = address;
          puts.put.push(['e1', '']);
          return Promise.resolve(1);
        },
      }),
      mayUse: () => Promise.resolve(true),
      frame: () => 'board-form',
    }));
    const said: unknown[] = [];
    countWhenPut(panel, (put) => {
      said.push(put);
    });
    expect(said).toEqual([undefined]);

    panel.apply(7, 'Harbour Pilot');
    // Nothing while it's on.
    expect(said.at(-1)).toBeUndefined();
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(said.at(-1)).toEqual({ tabId: 7, frame: 'board-form', address, put: [['e1', '']] });
  });

  it('shows each field a run fills as it goes in, and still once it’s over (DESIGN 7)', async () => {
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);
    const panel = agentPanel((_tabId, _title, _site, puts) => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => ({
        ...blank(),
        codeFirst: () => {
          for (const id of ['e1', 'e2']) {
            puts.put.push([id, 'Filled']);
            puts.changed?.();
          }
          return Promise.resolve(2);
        },
      }),
      mayUse: () => Promise.resolve(true),
      frame: () => 'board-form',
    }));
    const seen: [string, readonly string[] | undefined][] = [];
    panel.subscribe(() => {
      const { state, filled } = panel.shown();
      seen.push([state.is, filled?.ids]);
    });

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');

    expect(seen).toContainEqual(['working', ['e1']]);
    expect(seen).toContainEqual(['working', ['e1', 'e2']]);
    expect(panel.shown().filled).toEqual({ frame: 'board-form', ids: ['e1', 'e2'] });
    // Back at the form, the form's own view counts them.
    panel.back();
    expect(panel.shown().filled).toBeUndefined();
  });

  it('keeps what a tab’s runs put into its page, a run carried on adding to it', async () => {
    const address = 'https://jobs.lever.co/a/b/apply';
    const model = scriptedProvider([
      step({ action: 'ask_user', ids: [], question: 'Which of your two portfolios?' }),
      step({ action: 'stop', reason: 'Done.' }),
      step({ action: 'stop', reason: 'Done.' }),
      step({ action: 'stop', reason: 'Done.' }),
    ]);
    const given: Puts[] = [];
    // Code goes first on each run's page, each a field of its own: as the driver keeps it.
    const panel = agentPanel((_tabId, _title, _site, puts) => {
      given.push(puts);
      const run = given.length;
      return {
        route: () => Promise.resolve({ ok: true, provider: model }),
        answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
        page: () => ({
          ...blank(),
          codeFirst: () => {
            puts.address = address;
            if (run !== 3) puts.put.push([`e${String(run)}`, `Answer ${String(run)}`]);
            return Promise.resolve(1);
          },
        }),
        mayUse: () => Promise.resolve(true),
        frame: () => 'board-form',
      };
    });
    expect(panel.put()).toBeUndefined();

    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.put()).toEqual({
      tabId: 7,
      frame: 'board-form',
      address,
      put: [['e1', 'Answer 1']],
    });
    panel.carryOn();
    await expect.poll(() => model.requests.length).toBe(2);
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(given[1]).toBe(given[0]);
    expect(panel.put()?.put).toEqual([
      ['e1', 'Answer 1'],
      ['e2', 'Answer 2'],
    ]);

    // Another tab's page has its own, and one where nothing went in has nothing to take out.
    panel.apply(8, 'Deck Officer');
    await expect.poll(() => model.requests.length).toBe(3);
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(given[2]).not.toBe(given[0]);
    expect(panel.put()).toBeUndefined();
    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => model.requests.length).toBe(4);
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.put()?.put).toHaveLength(3);

    // Taken out, there's nothing more to take out there.
    panel.tookOut();
    expect(panel.put()).toBeUndefined();
    expect(given[0]?.put).toEqual([]);
  });

  it('has something to take out where a run only put a job in whole', async () => {
    const job: AddedEntry = {
      kind: 'job',
      index: 0,
      words: 'Deckhand, Ystad Ferries',
      section: 'Experience',
      line: [{ label: 'title', value: 'Deckhand' }],
      check: [],
      held: [],
      fields: ['e4'],
    };
    const model = scriptedProvider([step({ action: 'stop', reason: 'Done.' })]);
    const panel = agentPanel((_tabId, _title, _site, puts) => ({
      route: () => Promise.resolve({ ok: true, provider: model }),
      answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
      page: () => ({
        ...blank(),
        codeFirst: () => {
          puts.added.push(job);
          return Promise.resolve(1);
        },
      }),
      mayUse: () => Promise.resolve(true),
      frame: () => 'board-form',
    }));
    panel.apply(7, 'Harbour Pilot');
    await expect.poll(() => panel.shown().state.is).toBe('ended');

    expect(panel.put()).toMatchObject({ put: [], added: [job] });

    panel.tookOut();
    expect(panel.put()).toBeUndefined();
  });

  it('says the tab a run is in, and asks for a look each time one is over', async () => {
    const panel = agentPanel(
      servicesFor(
        [step({ action: 'stop', reason: 'Done.' }), step({ action: 'stop', reason: 'Done.' })],
        [],
      ),
    );
    let looks = 0;
    lookWhenOver(panel, () => {
      looks += 1;
    });

    panel.apply(7, 'Harbour Pilot');
    expect(panel.shown()).toMatchObject({ state: { is: 'starting' }, tabId: 7 });
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(looks).toBe(1);
    // Going back to the form is no run ending.
    panel.back();
    expect(looks).toBe(1);
    panel.apply(8, 'Deck Officer');
    await expect.poll(() => panel.shown().state.is).toBe('ended');
    expect(panel.shown().tabId).toBe(8);
    expect(looks).toBe(2);
  });
});
