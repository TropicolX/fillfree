import { describe, expect, it } from 'vitest';
import type { AgentElement, LeftEmpty } from '../../agent/action';
import type { AtSubmit } from '../../agent/loop';
import type { Pause } from '../../agent/policy';
import type { Field } from '../../page/snapshot/fields';
import type { AgentState } from './agent-run';
import { application, field, opened, settled } from './application-world';
import { canKeepFilling, endAtSubmit, leftAtSubmit } from './at-the-submit';

/*
 * The agent's stop for the person's answers, over once they've dealt with the last of them: the
 * real form beside the panel, held for a made-up stop (DESIGN 6, "The end, read from the form").
 */

const SAY = 'How do you say your name?';
const WATER = 'What draws you to working on the water?';
const TIDES = 'Which tides suit you?';
const SUBMIT: AgentElement = { id: 'e9', role: 'button', label: 'Submit', submits: true };
const READY = { why: 'ready-to-submit', action: { action: 'click', id: 'e9' } } as const;

/** The form as the run left it: its first question filled, and these open. */
const form = (...more: Field[]): Field[] => [
  field('e1', 'First name', { value: 'Linnea' }),
  field('e4', SAY),
  field('e5', WATER, { kind: 'longText' }),
  ...more,
];

/** The run stopped on both questions, at the submit. */
const stop = (atSubmit: Partial<AtSubmit> | null = {}): AgentState => ({
  is: 'ended',
  ending: {
    why: 'asked',
    ask: {
      fields: [
        { id: 'e4', words: SAY },
        { id: 'e5', words: WATER },
      ],
    },
    ...(atSubmit === null
      ? {}
      : { atSubmit: { submit: SUBMIT, pause: READY, reached: true, left: [], ...atSubmit } }),
  },
  lines: [],
  planted: [],
});

/** That form beside the panel, held for the stop and read since. */
async function held(...more: Field[]) {
  const beside = await opened(form(...more));
  beside.app.hold({ tabId: 7, frame: 'board', ids: ['e4', 'e5'] });
  await settled();
  return beside;
}

describe('a stop for the person’s answers, at the form’s submit', () => {
  it('is over once each question is answered, or skipped on its card, with what they left', async () => {
    const { app } = await held();
    const state = stop();

    expect(leftAtSubmit(state, app.seen())).toBeUndefined();
    app.skip('e4');
    expect(leftAtSubmit(state, app.seen())).toBeUndefined();
    await app.answer('e5', 'The tides.');
    expect(leftAtSubmit(state, app.seen())).toEqual([{ id: 'e4', words: SAY }]);

    // Asked again, it isn't over; answered then, nothing's left.
    app.askAgain();
    expect(leftAtSubmit(state, app.seen())).toBeUndefined();
    await app.answer('e4', 'lin-NAY-ah');
    expect(leftAtSubmit(state, app.seen())).toEqual([]);
  });

  it('isn’t over with one the page wouldn’t take, which is theirs to put right there', async () => {
    const { app, world } = await held();
    world.refuses = ['e4'];
    await app.answer('e4', 'lin-NAY-ah');
    app.skip('e5');
    // Set aside for the page, not skipped.
    expect(application(app.seen()).aside).toContain('e4');
    expect(leftAtSubmit(stop(), app.seen())).toBeUndefined();
  });

  it('is never over where the run stopped otherwise, or before the form is read since', async () => {
    const { app } = await held();
    app.skip('e4');
    app.skip('e5');
    expect(leftAtSubmit(stop(), app.seen())).toHaveLength(2);

    // No submit to press there, its AI's own words, or a run at work.
    expect(leftAtSubmit(stop(null), app.seen())).toBeUndefined();
    const said: AgentState = {
      is: 'ended',
      ending: { why: 'asked', ask: { said: 'Which portfolio?' } },
      lines: [],
      planted: [],
    };
    expect(leftAtSubmit(said, app.seen())).toBeUndefined();
    expect(leftAtSubmit({ is: 'ready' }, app.seen())).toBeUndefined();

    app.hold(undefined);
    expect(leftAtSubmit(stop(), app.seen())).toBeUndefined();
    expect(leftAtSubmit(stop(), { is: 'elsewhere' })).toBeUndefined();
  });

  it('waits where the form still needs something nobody asked, and says nothing of what it doesn’t', async () => {
    const needed = await held(field('e6', TIDES, { required: true }));
    needed.app.skip('e4');
    needed.app.skip('e5');
    expect(leftAtSubmit(stop(), needed.app.seen())).toBeUndefined();

    // One it doesn't need: the run had its go at it, or has still to come to it.
    const spare = await held(field('e6', TIDES), field('e7', 'Reference', { locked: true }));
    spare.app.skip('e4');
    spare.app.skip('e5');
    const both = [
      { id: 'e4', words: SAY },
      { id: 'e5', words: WATER },
    ];
    expect(leftAtSubmit(stop(), spare.app.seen())).toEqual(both);
    expect(leftAtSubmit(stop({ reached: false }), spare.app.seen())).toBeUndefined();

    // Nor does one nobody can change keep it waiting.
    const locked = await held(field('e7', 'Reference', { locked: true, required: true }));
    locked.app.skip('e4');
    locked.app.skip('e5');
    expect(leftAtSubmit(stop({ reached: false }), locked.app.seen())).toEqual(both);
    // Nor one the run asked that the form has shut since, as an answer before it can.
    const shut = await opened([field('e4', SAY), field('e5', WATER, { locked: true })]);
    shut.app.hold({ tabId: 7, frame: 'board', ids: ['e4', 'e5'] });
    await settled();
    shut.app.skip('e4');
    expect(leftAtSubmit(stop(), shut.app.seen())).toEqual(both.slice(0, 1));
  });

  it('names what earlier stops asked and they left empty, on steps before and here', async () => {
    const { app } = await held(field('e6', TIDES, { required: true }));
    const before: LeftEmpty[] = [{ words: 'Which days?' }, { id: 'e6', words: TIDES }];
    app.skip('e4');
    await app.answer('e5', 'The tides.');

    expect(leftAtSubmit(stop({ left: before }), app.seen())).toEqual([
      { words: 'Which days?' },
      { id: 'e4', words: SAY },
      { id: 'e6', words: TIDES },
    ]);
    // One of them answered since isn't left any more.
    const since = await held(field('e6', TIDES, { required: true, value: 'Spring tides' }));
    since.app.skip('e4');
    since.app.skip('e5');
    expect(leftAtSubmit(stop({ left: before }), since.app.seen())).toEqual([
      { words: 'Which days?' },
      { id: 'e4', words: SAY },
      { id: 'e5', words: WATER },
    ]);
  });

  it('leaves the send to “Carry on” where the run would send it itself, but for what they left empty', async () => {
    const { submit, reached, left } = { submit: SUBMIT, reached: true, left: [] };
    const sends = stop(null);
    if (sends.is === 'ended' && sends.ending.why === 'asked') {
      sends.ending = { ...sends.ending, atSubmit: { submit, reached, left } };
    }
    const { app } = await held();
    app.skip('e4');
    await app.answer('e5', 'The tides.');
    expect(leftAtSubmit(sends, app.seen())).toEqual([{ id: 'e4', words: SAY }]);

    app.askAgain();
    await app.answer('e4', 'lin-NAY-ah');
    expect(leftAtSubmit(sends, app.seen())).toBeUndefined();
  });

  it('may be filled further while the form has a question nobody asked them, once', async () => {
    const { app } = await held();
    const { steps } = application(app.seen());
    const over = (pause: Pause): AgentState => ({
      is: 'ended',
      ending: { why: 'paused', pause },
      lines: [],
      planted: [],
    });
    const skipped = (...ids: string[]) =>
      over({ ...READY, left: ids.map((id) => ({ id, words: id })) });

    expect(canKeepFilling({ state: over(READY) }, steps)).toBe(true);
    expect(canKeepFilling({ state: skipped('e4') }, steps)).toBe(true);
    expect(canKeepFilling({ state: over({ ...READY, why: 'daily-cap' }) }, steps)).toBe(true);
    // Nothing's left but a box beside the application, as the site's search.
    const beside = steps.map((step) =>
      step.field.id === 'e5' ? { ...step, field: { ...step.field, apart: true as const } } : step,
    );
    expect(canKeepFilling({ state: skipped('e4') }, beside)).toBe(false);
    // They were asked every one that's empty.
    expect(canKeepFilling({ state: skipped('e4', 'e5') }, steps)).toBe(false);
    // One that went through the rest has nothing more to come to, whatever's empty.
    expect(canKeepFilling({ state: over(READY), every: true }, steps)).toBe(false);
    // Not at the form's end.
    expect(canKeepFilling({ state: over({ why: 'bot-check' }) }, steps)).toBe(false);
    expect(canKeepFilling({ state: stop() }, steps)).toBe(false);
    expect(canKeepFilling({ state: { is: 'ready' } }, steps)).toBe(false);
  });

  it('ends the run there as the last is dealt with, and follows no more once stopped', async () => {
    const { app } = await held();
    const ended: unknown[] = [];
    let state = stop();
    const letGo = endAtSubmit(
      {
        shown: () => ({ state, title: 'Harbour Pilot' }),
        dealtWith: (left) => {
          ended.push(left);
          state = { is: 'ready' };
          return Promise.resolve();
        },
      },
      app,
    );

    app.skip('e4');
    expect(ended).toEqual([]);
    app.skip('e5');
    expect(ended).toEqual([
      [
        { id: 'e4', words: SAY },
        { id: 'e5', words: WATER },
      ],
    ]);

    state = stop();
    letGo();
    app.askAgain();
    app.skip('e4');
    app.skip('e5');
    expect(ended).toHaveLength(1);
  });
});
