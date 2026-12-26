import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import type { Beside } from './beside';
import { application, field, panel, settled, TITLE } from './application-world';

/*
 * A look a run or an answer overtook, made again once it's over: at the same form, what was done
 * there stands, and what the look came for shows with it.
 */

const WHY = 'Why do you want to work at Practice Studio?';
const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';

const FORM = (): Field[] => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', 'How do you say your name?'),
  field('e5', WHY, { kind: 'longText', required: true }),
];

/** The form as the panel sees it on its tab, at the job's posting. */
const at = (fields: Field[]): Extract<Beside, { is: 'application' }> => ({
  is: 'application',
  tabId: 7,
  frame: 'board',
  title: TITLE,
  address: POSTING,
  fields,
});

/** The panel beside the form, looked at once, and a second look waiting on the page. */
async function lookingAgain() {
  const fields = FORM();
  const made = panel(fields);
  made.world.beside = at(fields);
  made.app.start();
  await settled();
  const look = () => {
    const held = Promise.withResolvers<Beside>();
    made.world.pending.push(held.promise);
    void made.app.again();
    return (found: Beside = made.world.beside) => {
      held.resolve(found);
    };
  };
  return { ...made, fields, look };
}

describe('a look a run overtook, made again', () => {
  it('keeps what the run filled, and its undo', async () => {
    const { app, fields, look } = await lookingAgain();
    const lands = look();
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(application(app.seen())).toMatchObject({
      run: { state: 'filled', filled: 3, total: 5, yours: 2 },
      undoable: true,
    });
    expect(application(app.seen()).filled).toHaveLength(3);
    await app.undo();
    expect(fields.map(({ value }) => value)).toEqual(['', '', '', '', '']);
    expect(application(app.seen())).toMatchObject({ run: { state: 'ready' }, undoable: false });
  });

  it('keeps a run that began and ended before the look had read the page', async () => {
    const { app, fields, look } = await lookingAgain();
    const lands = look();
    await app.fill();
    lands();
    await settled();
    await settled();

    expect(application(app.seen())).toMatchObject({
      run: { state: 'filled', filled: 3, total: 5, yours: 2 },
      undoable: true,
    });
    await app.undo();
    expect(fields.map(({ value }) => value)).toEqual(['', '', '', '', '']);
  });

  it('shows the form’s next page where it came with such a run', async () => {
    const { app, world, look } = await lookingAgain();
    const lands = look();
    await app.fill();
    world.beside = at([field('p1', 'Phone'), field('p2', WHY)]);
    lands();
    await settled();
    await settled();

    const seen = application(app.seen());
    expect(seen.steps.map((step) => step.field.id)).toEqual(['p1', 'p2']);
    expect(seen).toMatchObject({ filled: [], undoable: false });
    expect(seen.run.state).not.toBe('filled');
  });

  it('keeps it where the page gave itself another title meanwhile', async () => {
    const { app, world, fields, look } = await lookingAgain();
    const lands = look();
    world.beforeFill = (id) => {
      if (id === 'e3') world.beside = { ...at(fields), title: `(1) ${TITLE}` };
    };
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(application(app.seen())).toMatchObject({
      title: `(1) ${TITLE}`,
      run: { state: 'filled', filled: 3 },
      undoable: true,
    });
  });

  it('shows what drew them to the job, kept as the look began', async () => {
    const { app, world, look } = await lookingAgain();
    world.whys[POSTING] = { drew: ['The mission'], line: 'I crossed on their night boat.' };
    const lands = look();
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(application(app.seen()).tap?.line).toBe('I crossed on their night boat.');
  });

  it('keeps the questions set aside, and the answer that can be gone back to', async () => {
    const { app, look } = await lookingAgain();
    await app.fill();
    app.skip('e5');
    const lands = look();
    const answering = app.answer('e4', 'AY-oh-mee-deh');
    lands();
    await answering;
    await settled();

    expect(application(app.seen())).toMatchObject({
      run: { state: 'filled', filled: 4, total: 5, yours: 1 },
      aside: ['e5'],
      skipped: ['e5'],
      changeable: true,
      undoable: true,
    });
  });

  it('opens the list the next card asks of', async () => {
    const { app, world, fields, look } = await lookingAgain();
    fields.splice(3, 0, field('e6', 'Country', { kind: 'combobox', required: true }));
    world.lists['e6'] = [
      { label: 'Norway', value: 'Norway', chosen: false },
      { label: 'Sweden', value: 'Sweden', chosen: false },
    ];
    const lands = look();
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(world.opened).toEqual(['e6']);
    expect(application(app.seen()).steps[3]?.field.options).toHaveLength(2);
  });

  it('opens each list once, on a page that says it changed as a list opens', async () => {
    const { app, world, fields } = await lookingAgain();
    fields.splice(3, 0, field('e6', 'Country', { kind: 'combobox', required: true }));
    world.lists['e6'] = [{ label: 'Norway', value: 'Norway', chosen: false }];
    Object.defineProperty(world, 'listWait', {
      get: () => {
        world.changed();
        return Promise.resolve();
      },
    });
    await app.again();
    await app.fill();
    await settled();

    expect(world.opened).toEqual(['e6']);
    expect(application(app.seen())).toMatchObject({ opening: null, undoable: true });
    expect(application(app.seen()).steps[3]?.field.options).toHaveLength(1);
  });

  it('starts afresh after a run the page cut short, not left filling', async () => {
    const { app, world, look } = await lookingAgain();
    const lands = look();
    world.beforeFill = (id) => {
      if (id === 'e2') world.gone = true;
    };
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(world.fills).toEqual(['e1']);
    expect(application(app.seen())).toMatchObject({ run: { state: 'ready' }, filled: [] });
  });

  it('counts what an undo couldn’t take out once', async () => {
    const { app, world, look } = await lookingAgain();
    await app.fill();
    world.stuck = ['e1', 'e2', 'e3'];
    const lands = look();
    const undoing = app.undo();
    lands();
    await undoing;
    await settled();

    expect(application(app.seen())).toMatchObject({
      run: { state: 'filled', filled: 3, total: 5, yours: 2 },
      filled: [],
      stillIn: ['e1', 'e2', 'e3'],
    });
  });

  it('starts afresh at the form’s next page', async () => {
    const { app, world, look } = await lookingAgain();
    const lands = look();
    world.beforeFill = (id) => {
      if (id === 'e3') world.beside = at([field('p1', 'Phone'), field('p2', WHY)]);
    };
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(application(app.seen())).toMatchObject({ filled: [], undoable: false });
    expect(application(app.seen()).run.state).not.toBe('filled');
  });

  it('starts afresh where the page was loaded again, its fields empty', async () => {
    const { app, world, look } = await lookingAgain();
    const lands = look();
    world.beforeFill = (id) => {
      if (id === 'e3') world.beside = at(FORM());
    };
    const filling = app.fill();
    lands();
    await filling;
    await settled();

    expect(application(app.seen())).toMatchObject({
      run: { state: 'ready' },
      filled: [],
      undoable: false,
    });
  });
});
