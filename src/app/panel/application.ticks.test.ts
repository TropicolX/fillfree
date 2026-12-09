import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import { AT, application, field, opened } from './application-world';

/* The side panel ticking a box at the person's press on its card, and taking the tick back. */

const choice = (label: string, id: string): FieldOption => ({
  id,
  label,
  value: label,
  chosen: false,
});
const CONSENT = 'I agree to the privacy notice';
const USED = 'Which of these have you used?';
const RADAR = choice('Radar', 'e3a');
const SONAR = choice('Sonar', 'e3b');
const CHARTS = choice('Paper charts', 'e3c');
const HEARD = 'How did you hear about this job?';

/** A form the profile fills one field of, with a box, a group of boxes and a question. */
const ASKED = (): Field[] => [
  field('e1', 'First name'),
  field('e2', CONSENT, { kind: 'checkbox', value: false }),
  field('e3', USED, { kind: 'checkboxes', value: [], options: [RADAR, SONAR, CHARTS] }),
  field('e4', HEARD),
];

/** The panel once a run has filled what the profile answers. */
async function filled() {
  const made = await opened(ASKED());
  await made.app.fill();
  return made;
}

describe('a box ticked from the side panel', () => {
  it('ticks the box on the page, says so in the log, and counts it done', async () => {
    const { app, world, fields } = await filled();
    expect(application(app.seen()).run).toMatchObject({ filled: 1, total: 4, yours: 3 });

    await app.tick('e2');

    expect(world.ticks).toEqual([['e2']]);
    expect(fields[1]?.value).toBe(true);
    const seen = application(app.seen());
    expect(seen.run).toEqual({ state: 'filled', filled: 2, total: 4, yours: 2 });
    expect(seen.filled.at(-1)).toEqual({
      topic: 'unknown',
      from: 'person',
      asked: CONSENT,
      ticked: true,
      at: AT,
    });
    expect(seen).toMatchObject({ aside: [], said: null, changeable: true });
  });

  it('ticks the boxes named of a group, and no other', async () => {
    const { app, world, fields } = await filled();

    await app.tick('e3', [CHARTS, RADAR]);

    expect(world.ticks).toEqual([['e3', 'Paper charts', 'Radar']]);
    // Held, and told for an undo, in the form's own order.
    expect(fields[2]?.value).toEqual(['Radar', 'Paper charts']);
    app.change();
    expect(application(app.seen()).changing).toMatchObject({ was: 'Radar\nPaper charts' });
    expect(application(app.seen()).run).toMatchObject({ filled: 2, yours: 2 });
  });

  it('keeps nothing of a tick for the next form', async () => {
    const { app, world } = await filled();

    await app.tick('e2');
    await app.tick('e3', [SONAR]);

    expect(world.keptAnswers).toEqual([]);
  });

  it('says so when the page doesn’t take a tick, and sets its question aside for the page', async () => {
    const { app, world, fields } = await filled();
    world.refuses = ['e2'];

    await app.tick('e2');

    expect(fields[1]?.value).toBe(false);
    expect(application(app.seen())).toMatchObject({
      aside: ['e2'],
      said: { id: 'e2', what: 'refused' },
      changeable: false,
      run: { filled: 1, yours: 3 },
    });
  });

  it('ticks nothing while a run is on, or for a field the form doesn’t have', async () => {
    const made = await opened(ASKED());
    const run = made.app.fill();
    await made.app.tick('e2');
    await run;
    await made.app.tick('e9');

    expect(made.world.ticks).toEqual([]);
  });

  it('looks afresh when the page goes from under a tick', async () => {
    const { app, world } = await filled();
    world.gone = true;
    world.beside = { is: 'elsewhere' };

    await app.tick('e2');

    expect(app.seen()).toEqual({ is: 'elsewhere' });
  });
});

describe('a tick gone back to', () => {
  it('is unticked on the page, asked afresh, and no longer told of or counted', async () => {
    const { app, world, fields } = await filled();
    await app.tick('e2');
    app.change();
    expect(application(app.seen()).changing).toMatchObject({ was: 'Ticked' });

    await app.untick();

    expect(world.emptied).toEqual([['e2', 'Ticked']]);
    expect(fields[1]?.value).toBe(false);
    const seen = application(app.seen());
    expect(seen).toMatchObject({ changing: null, said: null, changeable: false });
    expect(seen.run).toEqual({ state: 'filled', filled: 1, total: 4, yours: 3 });
    expect(seen.filled.some((each) => each.from === 'person')).toBe(false);
    // Its question is the person's again.
    expect(seen.steps[1]).toMatchObject({ by: 'model' });
  });

  it('unticks a group’s boxes, and the answer before them is the last again', async () => {
    const { app, fields } = await filled();
    await app.tick('e2');
    await app.tick('e3', [RADAR, SONAR]);
    app.change();

    await app.untick();

    expect(fields[2]?.value).toEqual([]);
    expect(application(app.seen())).toMatchObject({ changing: null, changeable: true });
    app.change();
    expect(application(app.seen()).changing).toMatchObject({
      was: 'Ticked',
      step: { field: { label: CONSENT } },
    });
  });

  it('says so where the box is still ticked after, and keeps it as the last answer', async () => {
    const { app, world, fields } = await filled();
    await app.tick('e2');
    world.stuck = ['e2'];
    app.change();

    await app.untick();

    expect(fields[1]?.value).toBe(true);
    expect(application(app.seen())).toMatchObject({
      changing: null,
      said: { id: 'e2', what: 'unchanged' },
      changeable: true,
      run: { filled: 2, yours: 2 },
    });
  });

  it('asks afresh, with no word of a fault, where the person has unticked it on the page themselves', async () => {
    const { app, fields } = await filled();
    await app.tick('e2');
    const box = fields[1];
    if (box) box.value = false;
    app.change();

    await app.untick();

    expect(application(app.seen())).toMatchObject({
      changing: null,
      said: null,
      changeable: false,
      run: { filled: 1, yours: 3 },
    });
  });

  it('unticks nothing where the answer gone back to is no tick', async () => {
    const { app, world, fields } = await filled();
    await app.answer('e4', 'A friend');
    app.change();

    await app.untick();

    expect(world.emptied).toEqual([]);
    expect(fields[3]?.value).toBe('A friend');
    expect(application(app.seen()).changing).not.toBeNull();
  });
});
