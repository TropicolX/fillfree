import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { application, field, opened, settled } from './application-world';
import { cardNow } from './cards';

/*
 * The side panel holding a form where the agent's run stopped for the person's answers (DESIGN 6,
 * "The agent's stop for the person's answers"): the questions it stopped on asked on the panel's
 * own cards, whatever the panel's own run has done.
 */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
const SAY = 'How do you say your name?';
const WATER = 'What draws you to working on the water?';

/** A form the profile fills two fields of, leaving three questions for the person. */
const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Email', { kind: 'email' }),
  field('e3', SPONSORSHIP, { kind: 'choice', options: [choice('Yes'), choice('No')] }),
  field('e4', SAY),
  field('e5', WATER, { kind: 'longText' }),
];

/** The question the panel's card asks now among those held, if there is one. */
const asking = (seen: ReturnType<typeof application>) =>
  cardNow(seen.steps, seen.aside, seen.held === undefined ? {} : { only: seen.held })?.question;

describe('the form the agent’s stop holds', () => {
  it('asks the questions it stopped on, on cards, though the panel’s own run hasn’t filled anything', async () => {
    const { app, world, fields } = await opened(ASKED());
    expect(application(app.seen()).run).toMatchObject({ state: 'ready', fillable: 2 });

    // Not held, a card's answer waits for a run to have had its go.
    await app.answer('e4', 'AY-oh-mee-deh');
    expect(world.fills).toEqual([]);

    // Held once the panel has read the form as the run left it: not from the read before.
    app.hold({ tabId: 7, frame: 'board', ids: ['e5', 'e4'] });
    expect(application(app.seen()).held).toBeUndefined();
    await settled();
    const held = application(app.seen());
    expect(held.held).toEqual(['e5', 'e4']);
    // In the form's order, and only those: the sponsorship question isn't one it stopped on.
    expect(asking(held)).toBe(SAY);

    await app.answer('e4', 'AY-oh-mee-deh');
    expect(fields.find(({ id }) => id === 'e4')?.value).toBe('AY-oh-mee-deh');
    expect(asking(application(app.seen()))).toBe(WATER);

    // The panel looks again as the run ends, and the hold stands.
    await app.again();
    expect(application(app.seen()).held).toEqual(['e5', 'e4']);
    expect(asking(application(app.seen()))).toBe(WATER);
  });

  it('holds the form in the stop’s tab and frame alone, and lets it go', async () => {
    const { app, world } = await opened(ASKED());

    app.hold({ tabId: 7, frame: 'another', ids: ['e4'] });
    await settled();
    expect(application(app.seen()).held).toBeUndefined();
    await app.answer('e4', 'AY-oh-mee-deh');
    expect(world.fills).toEqual([]);

    app.hold({ tabId: 7, frame: 'board', ids: ['e4'] });
    await settled();
    expect(application(app.seen()).held).toEqual(['e4']);
    app.hold(undefined);
    expect(application(app.seen()).held).toBeUndefined();
    await app.answer('e4', 'AY-oh-mee-deh');
    expect(world.fills).toEqual([]);
  });
});
