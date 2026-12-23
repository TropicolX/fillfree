import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { application, field, opened, settled } from './application-world';
import { statusOf } from './run-words';

/* The side panel taking back what a run filled, and nothing that's the person's. */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';

/** A form the profile fills three fields of, with a question for the person. */
const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', SPONSORSHIP, { kind: 'choice', options: [choice('Yes'), choice('No')] }),
];

/** The panel once a run has filled what the profile answers. */
async function filled() {
  const made = await opened(FORM());
  await made.app.fill();
  return made;
}

describe('undoing a fill from the side panel', () => {
  it('has nothing to undo until a run has filled something', async () => {
    const made = await opened(FORM());
    expect(application(made.app.seen()).undoable).toBe(false);

    await made.app.undo();
    expect(made.world.emptied).toEqual([]);

    await made.app.fill();
    expect(application(made.app.seen())).toMatchObject({ undoable: true, undone: null });
  });

  it('takes out what the run put in, the last first, and the form can be filled again', async () => {
    const { app, world, fields } = await filled();

    await app.undo();

    expect(world.emptied).toEqual([
      ['e3', 'linnea.h@example.com'],
      ['e2', 'Haverkamp'],
      ['e1', 'Linnea'],
    ]);
    expect(fields.map(({ value }) => value)).toEqual(['', '', '', '']);
    // Looked at afresh: the form as it stands, ready for a run, with nothing left to undo.
    expect(application(app.seen())).toMatchObject({
      run: { state: 'ready', fillable: 3, total: 4 },
      filled: [],
      undoable: false,
      undone: [],
    });
    // Nothing of the run's is in the form, so the line counts nothing filled.
    expect(statusOf(application(app.seen()).run)).toBe('Ready to fill 3 of 4 fields.');
  });

  it('isn’t lost when it’s pressed while a card’s answer is still on its way: it waits, then undoes', async () => {
    const { app, world, fields } = await filled();

    const answering = app.answer('e4', choice('No'));
    // Pressed before the answer is in the form.
    const undoing = app.undo();
    await Promise.all([answering, undoing]);

    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(fields.map(({ value }) => value)).toEqual(['', '', '', 'No']);
    expect(application(app.seen())).toMatchObject({ undoable: false, undone: [] });
  });

  it('isn’t lost either when the answer on its way is followed by a list the panel reads ahead', async () => {
    const { app, world, fields } = await opened([
      ...FORM(),
      field('e5', 'Country', { kind: 'combobox' }),
    ]);
    world.lists['e5'] = [choice('Ireland'), choice('Sweden')];
    await app.fill();

    // Pressed while the answer goes in: the panel is free for a moment between that and
    // opening the next card's list, and the undo is done in it or after the list is read.
    const answering = app.answer('e4', choice('No'));
    const undoing = app.undo();
    await Promise.all([answering, undoing]);

    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(fields.slice(0, 4).map(({ value }) => value)).toEqual(['', '', '', 'No']);
  });

  it('waits for the next card’s list to be read too, however long the page takes over it', async () => {
    const { app, world, fields } = await opened([
      ...FORM(),
      field('e5', 'Country', { kind: 'combobox' }),
    ]);
    world.lists['e5'] = [choice('Ireland'), choice('Sweden')];
    await app.fill();
    const shown = Promise.withResolvers<undefined>();
    world.listWait = shown.promise;
    // The answer is in, and the panel is opening the next card's list on the page.
    const answering = app.answer('e4', choice('No'));
    await settled();
    expect(application(app.seen()).opening).toBe('e5');

    const undoing = app.undo();
    await settled();
    expect(world.emptied).toEqual([]);
    shown.resolve(undefined);
    await Promise.all([answering, undoing]);

    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(fields.slice(0, 3).map(({ value }) => value)).toEqual(['', '', '']);
  });

  it('leaves what the person changed since, and what they answered on a card', async () => {
    const { app, world, fields } = await filled();
    await app.answer('e4', choice('No'));
    const first = fields.find(({ id }) => id === 'e1');
    if (first) first.value = 'Linn';

    await app.undo();

    // The card's answer was never the run's to take out, and the changed name isn't touched.
    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(fields.map(({ value }) => value)).toEqual(['Linn', '', '', 'No']);
    expect(application(app.seen())).toMatchObject({ undone: [] });
  });

  it('says which answers it couldn’t take out, by their fields and questions, in the form’s order', async () => {
    const { app, world } = await filled();
    world.stuck = ['e1', 'e3'];

    await app.undo();

    expect(application(app.seen()).undone).toEqual([
      { id: 'e1', asked: 'First name' },
      { id: 'e3', asked: 'Email' },
    ]);
    // The line over them counts them too: a run now would fill only the one it took out.
    expect(statusOf(application(app.seen()).run)).toBe(
      'Ready to fill 1 of 4 fields. 2 are filled already.',
    );

    // And once a run has filled that one, all three count as filled.
    world.stuck = [];
    await app.fill();
    expect(statusOf(application(app.seen()).run)).toBe('Filled 3 of 4 fields. 1 left for you.');
  });

  it('when the page stops answering partway, says which answers are still in the form', async () => {
    const { app, world, fields } = await filled();
    // The email comes out, then the page fails on the last name: the first name is never reached.
    world.breaksAt = 'e2';

    await app.undo();

    expect(world.emptied.map(([id]) => id)).toEqual(['e3']);
    expect(fields.map(({ value }) => value)).toEqual(['Linnea', 'Haverkamp', '', '']);
    // Never called done: both are named, in the form's order, to be changed on the page.
    expect(application(app.seen()).undone).toEqual([
      { id: 'e1', asked: 'First name' },
      { id: 'e2', asked: 'Last name' },
    ]);
  });

  it('says nothing more of the last undo once a run begins again', async () => {
    const { app } = await filled();
    await app.undo();

    await app.fill();

    expect(application(app.seen())).toMatchObject({ undoable: true, undone: null });
  });

  it('undoes nothing while a run is on, and looks afresh when the page goes from under it', async () => {
    const made = await opened(FORM());
    const run = made.app.fill();
    await made.app.undo();
    await run;
    expect(made.world.emptied).toEqual([]);

    made.world.gone = true;
    made.world.beside = { is: 'elsewhere' };
    await made.app.undo();
    expect(made.app.seen()).toEqual({ is: 'elsewhere' });
  });
});

describe('undoing the agent’s run from the side panel', () => {
  /** What its runs put into the form, in order, as the agent panel keeps it (`put`). */
  const RUN = {
    tabId: 7,
    frame: 'board',
    put: [
      ['e1', 'Linnea'],
      ['e2', 'Haverkamp'],
      ['e3', 'linnea.h@example.com'],
    ],
  } as const;

  /** The panel beside the form as the agent's run left it, looked at again once it was over. */
  async function afterRun() {
    const made = await opened(FORM());
    for (const [at, value] of ['Linnea', 'Haverkamp', 'linnea.h@example.com'].entries()) {
      const each = made.fields[at];
      if (each) each.value = value;
    }
    await made.app.again();
    return made;
  }

  it('takes out what its runs put in, the last first, but what they changed since', async () => {
    const { app, world, fields } = await afterRun();
    const last = fields.find(({ id }) => id === 'e2');
    if (last) last.value = 'Haverkamp-Lund';

    expect(await app.undoRun(RUN)).toBe(true);

    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
    expect(fields.map(({ value }) => value)).toEqual(['', 'Haverkamp-Lund', '', '']);
    // Looked at afresh, as after a fill's undo: ready to fill again, the undo said.
    expect(application(app.seen())).toMatchObject({
      run: { state: 'ready' },
      undoable: false,
      undone: [],
    });
  });

  it('takes out nothing where the panel looks at another tab or frame', async () => {
    const { app, world, fields } = await afterRun();

    expect(await app.undoRun({ ...RUN, tabId: 8 })).toBe(false);
    expect(await app.undoRun({ ...RUN, frame: 'cookies' })).toBe(false);

    expect(world.emptied).toEqual([]);
    expect(fields.map(({ value }) => value)).toEqual([
      'Linnea',
      'Haverkamp',
      'linnea.h@example.com',
      '',
    ]);
  });

  it('leaves a fill’s own undo to it where a run’s undo did nothing', async () => {
    const { app, world } = await filled();

    expect(await app.undoRun({ ...RUN, put: [] })).toBe(false);
    expect(world.emptied).toEqual([]);

    await app.undo();
    expect(world.emptied.map(([id]) => id)).toEqual(['e3', 'e2', 'e1']);
  });
});
