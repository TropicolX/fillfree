import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { fitWords } from './fit';
import { plan, type Answers } from './plan';
import { fillBroughtUp, runOn, stepsLeft, type FormPage } from './run';

/* A made-up person's answers in a form that asks more once some of it is answered. */

const answers: Answers = {
  profile: undefined,
  saved: [
    { topic: 'ethnicity', choice: 'groups', groups: ['asian'] },
    { topic: 'veteran', choice: 'no' },
    { topic: 'disability', choice: 'no' },
    { topic: 'moving', choice: 'yes' },
  ],
  workIn: null,
};

const field = (id: string, label: string, more: Partial<Field> = {}): Field => ({
  id,
  kind: 'combobox',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const LATINO = () => field('latino', 'Are you Hispanic or Latino?');
const RACE = () => field('race', 'Please identify your race');
const VETERAN = () => field('veteran', 'Veteran status');
const MOVING = (id: string) => field(id, 'Are you willing to relocate?');

const YES_NO = ['Yes', 'No'];
const LISTS: Readonly<Record<string, string[]>> = {
  latino: YES_NO,
  race: ['White', 'Asian', 'Two or More Races'],
  veteran: ['I am not a protected veteran', 'I identify as a protected veteran'],
};

/**
 * A form in memory whose lists show their choices only once opened, and where `then` changes it
 * once a field has been filled: `late` reads after, where the page takes a moment.
 */
function form(fields: Field[], then: Record<string, (fields: Field[]) => void>, late = 0) {
  const did: string[] = [];
  let reads = 0;
  let coming: { change: () => void; at: number }[] = [];
  const page: FormPage = {
    read: () => {
      reads += 1;
      for (const { change, at } of coming) if (at <= reads) change();
      coming = coming.filter(({ at }) => at > reads);
      return Promise.resolve(fields.map((each) => ({ ...each })));
    },
    choices: (id) =>
      Promise.resolve(
        (LISTS[id] ?? YES_NO).map((label) => ({ label, value: label, chosen: false })),
      ),
    fill: (id, fit) => {
      did.push(`${id}: ${fitWords(fit)}`);
      const target = fields.find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      if (target.hint === 'refuses') return Promise.resolve({ done: false, why: 'refused' });
      target.value = fitWords(fit);
      const change = then[id];
      if (change !== undefined) {
        const at = reads + 1 + late;
        coming.push({
          change: () => {
            change(fields);
          },
          at,
        });
      }
      return Promise.resolve({ done: true, value: target.value });
    },
  };
  return { page, did, fields, reads: () => reads };
}

/** `brought` drawn right under the field called `under`. */
const under = (id: string, brought: () => Field) => (fields: Field[]) => {
  fields.splice(fields.findIndex((each) => each.id === id) + 1, 0, brought());
};

const noWait = { wait: () => Promise.resolve() };

describe('what a run’s answers bring up', () => {
  it.each([
    ['at once', 0],
    ['a moment later', 1],
  ])('is filled too, where a saved answer says it and it’s drawn %s', async (_, late) => {
    const { page, did } = form(
      [LATINO(), VETERAN(), field('why', 'Why this job?', { kind: 'longText' })],
      { latino: under('latino', RACE) },
      late,
    );
    const told: string[] = [];

    const run = await runOn(page, answers, {
      ...noWait,
      onFilled: (step, value) => told.push(`${step.field.label}: ${value}`),
    });

    expect(did).toEqual(['latino: No', 'veteran: I am not a protected veteran', 'race: Asian']);
    expect(told.at(-1)).toBe('Please identify your race: Asian');
    expect(run.filled.map(({ step }) => step.field.id)).toEqual(['latino', 'veteran', 'race']);
    expect(run).toMatchObject({ missed: [], stopped: false });
    expect(run.before.map((step) => step.field.id)).toEqual(['latino', 'veteran', 'why']);
    expect(stepsLeft(run.after).map((step) => step.field.id)).toEqual(['why']);
  });

  it('is the person’s where nothing saved says it', async () => {
    const { page, did } = form([LATINO()], {
      latino: under('latino', () => field('gender', 'Gender')),
    });

    const run = await runOn(page, answers, noWait);

    expect(did).toEqual(['latino: No']);
    expect(stepsLeft(run.after).map((step) => step.field.id)).toEqual(['gender']);
  });

  it('is a field that was locked, or had nothing to choose, until then', async () => {
    const { page, did } = form(
      [
        LATINO(),
        field('race', 'Please identify your race', { locked: true }),
        field('move', 'Are you willing to relocate?', { kind: 'select' }),
      ],
      {
        latino: (fields) => {
          for (const each of fields) {
            each.locked = false;
            if (each.id === 'move') {
              each.options = YES_NO.map((label) => ({ label, value: label, chosen: false }));
            }
          }
        },
      },
    );

    await runOn(page, answers, noWait);

    expect(did).toEqual(['latino: No', 'race: Asian', 'move: Yes']);
  });

  it('brings up what comes next, one after another, but not without end', async () => {
    const then: Record<string, (fields: Field[]) => void> = {};
    for (let each = 1; each < 20; each += 1) {
      then[`m${String(each)}`] = under(`m${String(each)}`, () => MOVING(`m${String(each + 1)}`));
    }
    const { page, did } = form([MOVING('m1')], then);

    await runOn(page, answers, noWait);

    expect(did).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((id) => `${id}: Yes`));
  });

  it('touches nothing a second time: not one that refused, nor one emptied meanwhile', async () => {
    const { page, did } = form(
      [
        LATINO(),
        field('veteran', 'Veteran status', { hint: 'refuses' }),
        field('move', 'Are you willing to relocate?', { value: 'No' }),
      ],
      {
        latino: (fields) => {
          under('latino', RACE)(fields);
          for (const each of fields) if (each.id === 'move') each.value = '';
        },
      },
    );

    const run = await runOn(page, answers, noWait);

    expect(did).toEqual(['latino: No', 'veteran: I am not a protected veteran', 'race: Asian']);
    expect(run.missed.map(({ step, why }) => [step.field.id, why])).toEqual([
      ['veteran', 'refused'],
    ]);
  });

  it('ends once what it brought up won’t go in, with that said', async () => {
    const made = form([LATINO()], {
      latino: under('latino', () => field('race', 'Race', { hint: 'refuses' })),
    });

    const run = await runOn(made.page, answers, noWait);

    expect(made.did).toEqual(['latino: No', 'race: Asian']);
    expect(run.missed.map(({ step }) => step.field.id)).toEqual(['race']);
    expect(run.after.map((step) => step.field.id)).toEqual(['latino', 'race']);
    // Once to plan, and twice for what the first answer brought up: nothing went in after that.
    expect(made.reads()).toBe(3);
  });

  it('isn’t filled once the run is stopped', async () => {
    const { page, did, reads } = form([LATINO(), VETERAN()], { latino: under('latino', RACE) });

    const run = await runOn(page, answers, { ...noWait, stopped: () => did.length === 1 });

    expect(did).toEqual(['latino: No']);
    // Once to plan and once as it was left, with no wait for more.
    expect(reads()).toBe(2);
    expect(run.stopped).toBe(true);
    expect(stepsLeft(run.after).map((step) => step.field.id)).toEqual(['race', 'veteran']);
  });

  it('stops where the run is stopped among them', async () => {
    const { page, did, reads } = form([MOVING('m1')], {
      m1: under('m1', () => MOVING('m2')),
      m2: (fields) => {
        fields.push(MOVING('m3'), MOVING('m4'));
      },
    });

    const run = await runOn(page, answers, { ...noWait, stopped: () => did.length === 3 });

    expect(did).toEqual(['m1: Yes', 'm2: Yes', 'm3: Yes']);
    expect(run.stopped).toBe(true);
    // The one filled last isn't still to do: the form is read once more, as it was left.
    expect(stepsLeft(run.after).map((step) => step.field.id)).toEqual(['m4']);
    expect(reads()).toBe(6);
  });

  it('isn’t looked for where nothing went in', async () => {
    const waited: number[] = [];
    const { page, reads } = form([field('why', 'Why this job?', { kind: 'longText' })], {});

    await runOn(page, answers, {
      wait: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });

    expect(waited).toEqual([]);
    expect(reads()).toBe(2);
  });
});

describe('what one answer brings up', () => {
  it('is filled as the form is read then, but not what it held before, and that read is given back', async () => {
    const { page, did, fields } = form([LATINO(), VETERAN()], {
      race: under('race', () => MOVING('move')),
    });
    const had = plan(await page.read(), answers);
    // The person says no on its card, which brings up the race.
    for (const each of fields) if (each.id === 'latino') each.value = 'No';
    under('latino', RACE)(fields);

    const went = await fillBroughtUp(page, answers, had, {
      read: page.read,
      planned: (read) => plan(read, answers),
    });

    // "Veteran status" was there before the answer: a run's to fill, or the person's.
    expect(did).toEqual(['race: Asian', 'move: Yes']);
    expect(went.filled.map(({ value }) => value)).toEqual(['Asian', 'Yes']);
    expect(went.fields.map(({ id, value }) => [id, value])).toEqual([
      ['latino', 'No'],
      ['race', 'Asian'],
      ['move', 'Yes'],
      ['veteran', ''],
    ]);
  });
});
