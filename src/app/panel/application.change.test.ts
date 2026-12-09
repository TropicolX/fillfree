import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { application, field, opened, settled } from './application-world';
import { cardNow } from './cards';

/* The side panel going back to the last answer given on a card, to change it or keep it. */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const YES = choice('Yes');
const NO = choice('No');
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
const HEARD = 'How did you hear about this job?';

/** A form the profile fills one field of, with two questions for the person. */
const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e3', SPONSORSHIP, { kind: 'choice', options: [YES, NO] }),
  field('e4', HEARD),
];

/** The panel once a run has filled what the profile answers. */
async function filled() {
  const made = await opened(ASKED());
  await made.app.fill();
  return made;
}

describe('going back to an answer given on a card', () => {
  it('has nothing to go back to until an answer is given on a card', async () => {
    const { app } = await filled();
    expect(application(app.seen())).toMatchObject({ changeable: false, changing: null });

    app.change();
    expect(application(app.seen()).changing).toBeNull();

    await app.answer('e3', NO);
    expect(application(app.seen())).toMatchObject({ changeable: true, changing: null });
  });

  it('isn’t lost when it’s pressed while an answer is still on its way: that answer is the one gone back to', async () => {
    const { app } = await filled();
    await app.answer('e3', NO);

    const answering = app.answer('e4', 'A friend');
    // Pressed before the answer is in the form.
    app.change();
    expect(application(app.seen()).changing).toBeNull();
    await answering;
    await settled();

    expect(application(app.seen()).changing).toMatchObject({
      was: 'A friend',
      step: { field: { label: HEARD } },
    });
  });

  it('isn’t lost either when the answer on its way is followed by a list the panel reads ahead', async () => {
    const { app, world } = await opened([
      ...ASKED().slice(0, 2),
      field('e5', 'Country', { kind: 'combobox' }),
    ]);
    world.lists['e5'] = [choice('Ireland'), choice('Sweden')];
    await app.fill();

    const answering = app.answer('e3', NO);
    app.change();
    await answering;
    await settled();

    expect(application(app.seen()).changing).toMatchObject({
      was: 'No',
      step: { field: { label: SPONSORSHIP } },
    });
  });

  it('brings back the last question as it was asked, with what was answered', async () => {
    const { app } = await filled();
    await app.answer('e3', NO);

    app.change();

    const { changing } = application(app.seen());
    expect(changing).toMatchObject({ was: 'No', step: { by: 'person', why: 'never-guessed' } });
    expect(changing?.step.field).toMatchObject({ label: SPONSORSHIP, options: [YES, NO] });
  });

  it('puts the new answer in over the old one, counts and tells of nothing new, and carries on', async () => {
    const { app, world, fields } = await filled();
    await app.answer('e3', NO);
    const before = application(app.seen());
    app.change();

    await app.answer('e3', YES);

    expect(world.overs).toEqual([['e3', 'No']]);
    expect(fields.find(({ id }) => id === 'e3')?.value).toBe('Yes');
    const seen = application(app.seen());
    expect(seen).toMatchObject({ changing: null, said: null, changeable: true });
    // The same form, so the same count.
    expect(seen.run).toEqual(before.run);
    expect(seen.filled).toEqual(before.filled);
    // The cards go on from where they were, and going back again starts from the new answer.
    expect(cardNow(seen.steps, seen.aside)?.question).toBe(HEARD);
    app.change();
    expect(application(app.seen()).changing?.was).toBe('Yes');
  });

  it('counts the form again after a change: another answer can bring up a question that wasn’t there', async () => {
    const { app, world, fields } = await filled();
    await app.answer('e3', NO);
    expect(application(app.seen()).run).toEqual({ state: 'filled', filled: 2, total: 3, yours: 1 });
    app.change();
    // Saying yes brings up a follow-up on the page.
    world.beforeFill = (id) => {
      if (id === 'e3') fields.splice(2, 0, field('e6', 'Which visa will you need?'));
    };

    await app.answer('e3', YES);

    const seen = application(app.seen());
    // Still two filled, one of them changed; four fields now, and two of them the person's.
    expect(seen.run).toEqual({ state: 'filled', filled: 2, total: 4, yours: 2 });
    expect(cardNow(seen.steps, seen.aside)?.question).toBe('Which visa will you need?');
  });

  it('keeps the answer as it is when asked to, and sends the page nothing', async () => {
    const { app, world } = await filled();
    await app.answer('e3', NO);
    const fills = world.fills.length;
    app.change();

    app.keep();

    expect(application(app.seen()).changing).toBeNull();
    expect(world.fills).toHaveLength(fills);
  });

  it('says so when the page doesn’t take the change: what’s there is the person’s by now', async () => {
    const { app, fields } = await filled();
    await app.answer('e4', 'A friend');
    // They've changed it on the page since.
    const heard = fields.find(({ id }) => id === 'e4');
    if (heard) heard.value = 'A colleague';
    app.change();

    await app.answer('e4', 'A job board');

    expect(heard?.value).toBe('A colleague');
    expect(application(app.seen())).toMatchObject({
      changing: null,
      said: { id: 'e4', what: 'unchanged' },
    });
  });

  it('goes back to nothing while a run is on, and a new look forgets the answers given', async () => {
    const { app, world } = await filled();
    await app.answer('e3', NO);

    await app.again();
    expect(application(app.seen())).toMatchObject({ changeable: false, changing: null });
    app.change();
    expect(application(app.seen()).changing).toBeNull();

    world.beside = { is: 'elsewhere' };
    world.changed();
    await settled();
    app.change();
    app.keep();
    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });
});
