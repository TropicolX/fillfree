import { describe, expect, it } from 'vitest';
import type { Field } from '../../page/snapshot/fields';
import { application, field, panel, settled, TITLE } from './application-world';
import { statusOf } from './run-words';

/*
 * The form's view after the agent's run (DESIGN 7, "The agent's run has a fill's ways back"): what
 * the run put in counts as filled, as a fill's would, so the line doesn't say there was nothing to
 * fill once the run filled it.
 */

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const SAY = 'How do you say your name?';
const WATER = 'What draws you to working on the water?';

/** A form the agent's run put the name and email into, leaving two questions for the person. */
const FORM = (): Field[] => [
  field('e1', 'First name', { value: 'Tem' }),
  field('e2', 'Email', { kind: 'email', value: 'tem@harbour.test' }),
  field('e4', SAY),
  field('e5', WATER, { kind: 'longText' }),
];

/** What the agent's runs put into the page, by its fields' IDs. */
const PUT = {
  tabId: 7,
  frame: 'board',
  address: ADDRESS,
  put: [
    ['e1', ''],
    ['e2', ''],
  ] as const,
};

/** The panel beside the form, looked at once, after `before`. */
async function looked(
  before: (app: ReturnType<typeof panel>['app']) => void = () => undefined,
  fields = FORM(),
) {
  const made = panel(fields);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    address: ADDRESS,
    fields,
  };
  before(made.app);
  made.app.start();
  await settled();
  return made;
}

describe('the form’s view after the agent’s run', () => {
  it('counts what the run put in as filled, and each answer after it', async () => {
    const { app } = await looked((made) => {
      made.ranHere(PUT);
    });
    const { run } = application(app.seen());
    expect(run).toEqual({ state: 'filled', filled: 2, total: 4, yours: 2 });
    expect(statusOf(run)).toBe('Filled 2 of 4 fields. 2 left for you.');

    await app.answer('e4', 'AY-oh-mee-deh');
    expect(application(app.seen()).run).toMatchObject({ state: 'filled', filled: 3, yours: 1 });
  });

  it('stands as a finished fill where the run filled every field', async () => {
    const { app } = await looked(
      (made) => {
        made.ranHere(PUT);
      },
      FORM().slice(0, 2),
    );
    const { run } = application(app.seen());
    expect(run).toEqual({ state: 'filled', filled: 2, total: 2, yours: 0 });
    expect(statusOf(run)).toBe('Filled all 2 fields. Check it before you go on.');
  });

  it('says what the run put in beside what a fill would, where code can fill more', async () => {
    const { app } = await looked(
      (made) => {
        made.ranHere(PUT);
      },
      [...FORM(), field('e6', 'Last name')],
    );
    const { run } = application(app.seen());
    expect(run).toMatchObject({ state: 'ready', fillable: 1, total: 5, still: 2 });
    expect(statusOf(run)).toBe('Ready to fill 1 of 5 fields. 2 are filled already.');
  });

  it('counts what an undo leaves in with what the run put in, each field once', async () => {
    const more = [...FORM(), field('e6', 'Last name')];
    const ran = (made: ReturnType<typeof panel>['app']) => {
      made.ranHere(PUT);
    };
    // The run's two, then a fill of one more, which its undo can't take out.
    const filled = await looked(ran, more);
    await filled.app.fill();
    filled.world.stuck = ['e6'];
    await filled.app.undo();
    expect(application(filled.app.seen()).undone).toEqual([{ id: 'e6', asked: 'Last name' }]);
    expect(statusOf(application(filled.app.seen()).run)).toBe(
      'Filled 3 of 5 fields. 2 left for you.',
    );

    // The run's own undo, which leaves one of its two in: that one, and not twice.
    const put = [
      ['e1', 'Tem'],
      ['e2', 'tem@harbour.test'],
    ] as const;
    const ranOnly = await looked(ran, [...FORM(), field('e6', 'Last name')]);
    ranOnly.world.stuck = ['e1'];
    expect(await ranOnly.app.undoRun({ ...PUT, put })).toBe(true);
    expect(statusOf(application(ranOnly.app.seen()).run)).toBe(
      'Ready to fill 2 of 5 fields. 1 is filled already.',
    );
  });

  it('counts nothing on another page, or once nothing it put in is kept', async () => {
    const { app } = await looked((made) => {
      made.ranHere({ ...PUT, address: 'https://jobs.example/harbourline/pilot' });
    });
    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 2 });

    app.ranHere({ ...PUT, put: [['e4', '']] });
    await app.again();
    // Its field holds nothing now: nothing of the run's is there to count.
    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 2 });

    app.ranHere(undefined);
    await app.again();
    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 2 });
  });

  it('counts nothing of the run’s once its fill is taken out', async () => {
    const { app, fields } = await looked((made) => {
      made.ranHere(PUT);
    });
    expect(await app.undoRun(PUT)).toBe(true);

    // Typed in again by the person: theirs, not the run's.
    for (const [at, value] of ['Tem', 'tem@harbour.test'].entries()) {
      const each = fields[at];
      if (each) each.value = value;
    }
    await app.again();
    expect(application(app.seen()).run).toEqual({ state: 'nothing', yours: 2 });
  });
});
