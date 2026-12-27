import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { application, field, opened, PERSON, settled } from './application-world';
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

  it('empties the fields one at a time, each going from its section and from the log', async () => {
    const { app, world } = await filled();
    world.pace = 100;
    const open = () =>
      application(app.seen())
        .steps.filter(({ by }) => by !== 'nobody')
        .map(({ field: { id } }) => id);

    const undoing = app.undo();
    await settled();
    // The last one is in hand, and seen so before it goes.
    expect(world.emptied).toEqual([]);
    expect(application(app.seen())).toMatchObject({
      run: { state: 'undoing', out: [], topic: 'email' },
      undoable: false,
    });
    expect(statusOf(application(app.seen()).run)).toBe('Emptying what fillfree filled.');

    world.waiting.shift()?.();
    await settled();
    const seen = application(app.seen());
    expect(seen.run).toEqual({ state: 'undoing', out: ['e3'], topic: 'last-name' });
    expect(seen.filled.map(({ topic }) => topic)).toEqual(['first-name', 'last-name']);
    expect(open()).toEqual(['e3', 'e4']);

    for (let left = 2; left > 0; left -= 1) {
      world.waiting.shift()?.();
      await settled();
    }
    await undoing;
    expect(application(app.seen())).toMatchObject({ run: { state: 'ready' }, emptied: 3 });
    expect(world.waited.slice(-3)).toEqual([100, 100, 100]);
  });

  it('shows the form afresh once, with what the undo did said on it', async () => {
    const { app, world } = await filled();
    world.stuck = ['e3'];
    const shown: unknown[] = [];
    app.subscribe(() => {
      const { run, undone } = application(app.seen());
      if (run.state !== 'undoing') shown.push([statusOf(run), undone]);
    });

    await app.undo();

    expect(shown).toEqual([
      ['Ready to fill 2 of 4 fields. 1 is filled already.', [{ id: 'e3', asked: 'Email' }]],
    ]);
  });

  it('takes 1.2 seconds at most, however many fields it empties', async () => {
    const made = await opened(
      Array.from({ length: 20 }, (_, at) => field(`e${String(at)}`, 'First name')),
    );
    await made.app.fill();
    made.world.pace = 100;
    const undoing = made.app.undo();
    await settled();
    for (let left = 20; left > 0; left -= 1) {
      made.world.waiting.shift()?.();
      await settled();
    }
    await undoing;

    expect(made.world.emptied).toHaveLength(20);
    expect(made.world.waited.slice(-20)).toEqual(Array.from({ length: 20 }, () => 60));
  });

  it('keeps an answer the page won’t let go of in its section and in the log, and goes straight on', async () => {
    const { app, world } = await filled();
    world.stuck = ['e3'];
    world.pace = 100;

    const undoing = app.undo();
    await settled();
    world.waiting.shift()?.();
    await settled();
    // The email stays, and the last name is out in the same beat.
    const seen = application(app.seen());
    expect(seen.run).toEqual({ state: 'undoing', out: ['e2'], topic: 'first-name' });
    expect(seen.filled.map(({ topic }) => topic)).toEqual(['first-name', 'email']);
    expect(seen.steps.find((step) => step.field.id === 'e3')?.by).toBe('nobody');

    world.waiting.shift()?.();
    await undoing;
    expect(application(app.seen())).toMatchObject({ emptied: 2, undone: [{ id: 'e3' }] });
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

  it('says a field that’s still filled once, though two fills put it in', async () => {
    const { app, world, fields } = await filled();
    // They empty it on the page, and fill the form again.
    fields[0] = field('e1', 'First name');
    await app.fill();
    world.stuck = ['e1'];

    await app.undo();

    const seen = application(app.seen());
    expect(world.emptied).toHaveLength(4);
    expect(seen.undone).toEqual([{ id: 'e1', asked: 'First name' }]);
    expect(statusOf(seen.run)).toBe('Ready to fill 2 of 4 fields. 1 is filled already.');
  });

  describe('with a file the site took out of its input', () => {
    // Two spaces, which the page's own list draws as one.
    const NAME = 'linnea  haverkamp.pdf';
    const RESUME = { name: NAME, type: 'application/pdf', data: 'AAAA' };

    type Made = Awaited<ReturnType<typeof opened>>;

    /** A fill through to its end, with every wait for the file over at once. */
    async function fillWhole({ app, world }: Made) {
      const run = { over: false };
      const filling = app.fill().then(() => {
        run.over = true;
      });
      while (!run.over) {
        await settled();
        for (const pass of world.waiting.splice(0)) pass();
      }
      await filling;
    }

    /**
     * The panel once a run attached the resume, whose box the site then swapped for `after`, and
     * an undo; `between`, what the person did between the two.
     */
    async function swapped(
      after: Field[],
      { stuck = [], between }: { stuck?: string[]; between?: (made: Made) => Promise<void> } = {},
    ) {
      const form = [field('e1', 'First name'), field('e2', 'Resume', { kind: 'file', value: [] })];
      const made = await opened(form, { ...PERSON, resume: RESUME });
      const { app, world, fields } = made;
      world.beforeFill = () => {
        fields.splice(1, 1, ...after);
      };
      world.taken = { [NAME]: 'e9' };
      world.stuck = stuck;
      await fillWhole(made);
      await between?.(made);
      await app.undo();
      return application(app.seen());
    }

    it('says it’s still in, by the question of the box that lists it now', async () => {
      const seen = await swapped([
        field('e6', 'Cover letter', { kind: 'file', value: [] }),
        field('e7', 'Resume', { kind: 'file', value: ['linnea haverkamp.pdf'] }),
      ]);

      expect(seen).toMatchObject({ undone: [{ id: 'e9', asked: 'Resume' }], emptied: 1 });
      expect(statusOf(seen.run)).toBe('Ready to fill 1 of 3 fields. 1 is filled already.');
    });

    it('says the box it was put in, where another lists a file of the same name', async () => {
      const seen = await swapped([
        field('e3', 'More files', { kind: 'file', value: [NAME] }),
        field('e2', 'Resume', { kind: 'file', value: [NAME] }),
      ]);

      expect(seen).toMatchObject({ undone: [{ id: 'e9', asked: 'Resume' }] });
    });

    it('says it once, though it went in twice: the person took it out, and filled again', async () => {
      const listed = field('e7', 'Resume', { kind: 'file', value: ['linnea haverkamp.pdf'] });
      const seen = await swapped([listed], {
        between: async (made) => {
          made.fields.splice(1, 1, field('e8', 'Resume', { kind: 'file', value: [] }));
          made.world.beforeFill = () => undefined;
          await fillWhole(made);
          expect(made.world.attached).toHaveLength(2);
          made.fields.splice(1, 1, listed);
        },
      });

      expect(seen).toMatchObject({ undone: [{ id: 'e9', asked: 'Resume' }], emptied: 1 });
      expect(statusOf(seen.run)).toBe('Ready to fill 1 of 2 fields. 1 is filled already.');
    });

    it('says it by the file’s name where the box has gone', async () => {
      const seen = await swapped([], { stuck: ['e1'] });

      expect(seen).toMatchObject({
        undone: [
          { id: 'e9', asked: NAME },
          { id: 'e1', asked: 'First name' },
        ],
        emptied: 0,
      });
      // The file is no field of the form now, so it isn't counted as one.
      expect(statusOf(seen.run)).toBe('Filled all 1 field. Check it before you go on.');
    });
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

  it('says it has begun as it does, before anything is out, and not where it can’t', async () => {
    const { app, world } = await afterRun();
    const emptied: number[] = [];
    const began = () => emptied.push(world.emptied.length);

    await app.undoRun({ ...RUN, tabId: 8 }, began);
    expect(emptied).toEqual([]);

    await app.undoRun(RUN, began);
    expect(emptied).toEqual([0]);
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
