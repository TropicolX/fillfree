import { describe, expect, it } from 'vitest';
import type { Step } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import type { Assessment } from '../../questions/assessment';
import { emptiedWords, finishOf, leftFor, markedOf, statusOf } from './run-words';

/* What the panel says about a run, and about what the run leaves for the person. */

describe('a run’s state in a sentence', () => {
  it.each([
    [{ state: 'empty' } as const, 'Nothing to fill this with yet.'],
    [{ state: 'nothing', yours: 4 } as const, 'Nothing here fillfree can fill. 4 left for you.'],
    [{ state: 'nothing', yours: 0 } as const, 'Nothing left to fill here.'],
    [{ state: 'ready', fillable: 6, total: 9 } as const, 'Ready to fill 6 of 9 fields.'],
    [{ state: 'ready', fillable: 1, total: 1 } as const, 'Ready to fill 1 of 1 field.'],
    [
      { state: 'ready', fillable: 1, total: 1, adding: { jobs: 2, schools: 1 } } as const,
      'Ready to fill 1 of 1 field, and add 2 jobs and a school.',
    ],
    [
      { state: 'ready', fillable: 0, total: 0, adding: { jobs: 1, schools: 0 } } as const,
      'Ready to add a job.',
    ],
    [
      { state: 'ready', fillable: 3, total: 5, adding: { jobs: 0, schools: 2 } } as const,
      'Ready to fill 3 of 5 fields, and add 2 schools.',
    ],
    [
      { state: 'ready', fillable: 7, total: 16, from: 'Pilotage roles' } as const,
      'Ready to fill 7 of 16 fields from Pilotage roles.',
    ],
    [
      {
        state: 'ready',
        fillable: 3,
        total: 5,
        adding: { jobs: 2, schools: 0 },
        from: 'Pilotage roles',
      } as const,
      'Ready to fill 3 of 5 fields from Pilotage roles, and add 2 jobs.',
    ],
    [
      {
        state: 'ready',
        fillable: 0,
        total: 0,
        adding: { jobs: 1, schools: 0 },
        from: 'Pilotage roles',
      } as const,
      'Ready to add a job from Pilotage roles.',
    ],
    // What fillfree put in before and is still in, after what a run would fill now.
    [
      { state: 'ready', fillable: 6, total: 16, still: 7 } as const,
      'Ready to fill 6 of 16 fields. 7 are filled already.',
    ],
    [
      {
        state: 'ready',
        fillable: 2,
        total: 5,
        adding: { jobs: 1, schools: 0 },
        still: 1,
      } as const,
      'Ready to fill 2 of 5 fields, and add a job. 1 is filled already.',
    ],
    [{ state: 'filling' } as const, 'Filling the form.'],
    [{ state: 'stopped', filled: 2, total: 9 } as const, 'Stopped after 2 of 9 fields.'],
    [
      { state: 'filled', filled: 6, total: 9, yours: 3 } as const,
      'Filled 6 of 9 fields. 3 left for you.',
    ],
    [
      { state: 'filled', filled: 9, total: 9, yours: 0 } as const,
      'Filled all 9 fields. Check it before you go on.',
    ],
    [
      { state: 'filled', filled: 6, total: 9, yours: 0 } as const,
      'Filled 6 of 9 fields. Check it before you go on.',
    ],
    // The jobs and schools it put in whole, on a form that takes them one at a time.
    [
      {
        state: 'filled',
        filled: 5,
        total: 8,
        yours: 3,
        added: { jobs: 2, schools: 1 },
      } as const,
      'Filled 5 of 8 fields, and added 2 jobs and a school. 3 left for you.',
    ],
    [
      {
        state: 'filled',
        filled: 8,
        total: 8,
        yours: 0,
        added: { jobs: 1, schools: 0 },
      } as const,
      'Filled all 8 fields, and added a job. Check it before you go on.',
    ],
    [
      { state: 'filled', filled: 0, total: 3, yours: 3, added: { jobs: 2, schools: 0 } } as const,
      'Added 2 jobs. 3 left for you.',
    ],
    [
      { state: 'stopped', filled: 5, total: 8, added: { jobs: 2, schools: 1 } } as const,
      'Stopped after 5 of 8 fields, 2 jobs and a school.',
    ],
    [
      { state: 'stopped', filled: 5, total: 8, added: { jobs: 0, schools: 1 } } as const,
      'Stopped after 5 of 8 fields and a school.',
    ],
  ])('%o', (run, words) => {
    expect(statusOf(run)).toBe(words);
  });
});

describe('the number a run’s line puts on the highlighter', () => {
  it('is what one press fills, on a ready line, in the line’s own words', () => {
    const run = { state: 'ready', fillable: 6, total: 9 } as const;
    expect(markedOf(run)).toBe('6 of 9');
    expect(statusOf(run)).toContain(markedOf(run));
    expect(markedOf({ ...run, adding: { jobs: 2, schools: 0 } })).toBe('6 of 9');
  });

  it('is nothing on a line with nothing to fill, a stop, or a fill’s end', () => {
    expect(
      markedOf({ state: 'ready', fillable: 0, total: 3, adding: { jobs: 2, schools: 0 } }),
    ).toBe(undefined);
    expect(markedOf({ state: 'nothing', yours: 4 })).toBeUndefined();
    expect(markedOf({ state: 'filling' })).toBeUndefined();
    expect(markedOf({ state: 'stopped', filled: 3, total: 9 })).toBeUndefined();
    expect(markedOf({ state: 'filled', filled: 6, total: 9, yours: 3 })).toBeUndefined();
  });
});

describe('a run’s finish', () => {
  it('is a fill that left nothing for the person: what it filled, then what’s theirs, and the card’s line', () => {
    expect(finishOf({ state: 'filled', filled: 9, total: 9, yours: 0 })).toEqual({
      done: 'Filled all 9 fields.',
      next: 'Check it before you go on.',
      shown: { words: 'all 9 ', marked: 'filled.' },
    });
    expect(finishOf({ state: 'filled', filled: 6, total: 9, yours: 0 })).toEqual({
      done: 'Filled 6 of 9 fields.',
      next: 'Check it before you go on.',
      shown: { words: '6 of 9 ', marked: 'filled.' },
    });
    const added = { jobs: 2, schools: 1 };
    expect(finishOf({ state: 'filled', filled: 9, total: 9, yours: 0, added })?.shown).toEqual({
      words: 'all 9 ',
      marked: 'filled.',
    });
    // Nothing on the form but those: the card says them.
    expect(finishOf({ state: 'filled', filled: 0, total: 2, yours: 0, added })).toEqual({
      done: 'Added 2 jobs and a school.',
      next: 'Check it before you go on.',
      shown: { words: '2 jobs and a school ', marked: 'added.' },
    });
  });

  it('isn’t one while anything is left for them, or before a fill has ended', () => {
    expect(finishOf({ state: 'filled', filled: 6, total: 9, yours: 3 })).toBeUndefined();
    expect(finishOf({ state: 'stopped', filled: 6, total: 9 })).toBeUndefined();
    expect(finishOf({ state: 'filling' })).toBeUndefined();
    expect(finishOf({ state: 'ready', fillable: 9, total: 9 })).toBeUndefined();
    expect(finishOf({ state: 'nothing', yours: 0 })).toBeUndefined();
  });
});

let ids = 0;
const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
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
const fit = { kind: 'text' as const, text: 'Linnea', sure: true };

describe('what a form leaves for the person', () => {
  it('names each field still to do by what it asks, in the form’s order, with why it’s theirs', () => {
    const steps: Step[] = [
      {
        field: field('First name', { value: 'Linnea' }),
        topic: 'first-name',
        by: 'nobody',
        why: 'filled',
      },
      { field: field('Preferred name'), topic: 'unknown', by: 'model' },
      { field: field('Phone'), topic: 'phone', by: 'person', why: 'missing' },
      { field: field('Country'), topic: 'country', by: 'person', why: 'no-fit' },
      {
        field: field('Mobile', { kind: 'tel', value: '+47' }),
        topic: 'phone',
        by: 'person',
        why: 'no-code',
      },
      { field: field('Resume/CV', { kind: 'file' }), topic: 'resume', by: 'upload' },
      {
        field: field('Will you now or in the future require visa sponsorship?'),
        topic: 'visa-sponsorship',
        by: 'person',
        why: 'never-guessed',
      },
      {
        field: field('Expected salary', { kind: 'number' }),
        topic: 'salary',
        by: 'person',
        why: 'never-guessed',
        saved: '£45,000 to £55,000 a year',
      },
      { field: field('Email'), topic: 'email', by: 'code', from: 'profile', fit },
      {
        field: field('Employee ID', { locked: true }),
        topic: 'unknown',
        by: 'nobody',
        why: 'locked',
      },
    ];

    expect(leftFor(steps).map(({ label, why }) => [label, why])).toEqual([
      ['Preferred name', 'Yours to answer.'],
      ['Phone', 'Not in your profile.'],
      ['Country', 'What your profile has doesn’t fit this field.'],
      ['Mobile', 'This field takes a number with its country code.'],
      ['Resume/CV', 'A file to attach.'],
      ['Will you now or in the future require visa sponsorship?', 'fillfree never guesses this.'],
      ['Expected salary', 'You saved £45,000 to £55,000 a year. This one’s yours to choose.'],
      ['Email', 'fillfree couldn’t fill this one.'],
    ]);
    // Only the one the page didn't take is an error, with its code.
    expect(
      leftFor(steps).flatMap(({ label, code }) => (code === undefined ? [] : [[label, code]])),
    ).toEqual([['Email', 'E306']]);
  });

  it('says a list didn’t have what the profile says, which is no error', () => {
    const [left] = leftFor([
      {
        field: field('Discipline', { kind: 'combobox' }),
        topic: 'field-of-study',
        by: 'code',
        from: 'profile',
        fit: { kind: 'text', text: 'Nautical Science', sure: true },
      },
    ]);
    expect(left).toMatchObject({ why: 'What your profile has doesn’t fit this field.' });
    expect(left).not.toHaveProperty('code');
  });

  it('names a field with no words of its own by its group’s, or says it has none', () => {
    const steps: Step[] = [
      { field: field('', { group: 'Home address' }), topic: 'unknown', by: 'model' },
      { field: field(''), topic: 'unknown', by: 'model' },
    ];

    expect(leftFor(steps).map(({ label }) => label)).toEqual([
      'Home address',
      'A field with no label',
    ]);
  });

  it('leaves how they heard of the job theirs where fillfree didn’t find it, or no option says so', () => {
    const steps: Step[] = [
      {
        field: field('How did you hear about us?'),
        topic: 'how-heard',
        by: 'person',
        why: 'missing',
      },
      { field: field('Source'), topic: 'how-heard', by: 'person', why: 'no-fit' },
    ];

    expect(leftFor(steps).map(({ why }) => why)).toEqual([
      'Yours to answer.',
      'No option says where fillfree found it.',
    ]);
  });

  it('leaves years with a skill theirs where the profile can’t date it, or can’t answer as asked', () => {
    const steps: Step[] = [
      {
        field: field('How many years of experience do you have with sonar?'),
        topic: 'years',
        by: 'person',
        why: 'missing',
      },
      {
        field: field('Do you have 3+ years of experience with radar?'),
        topic: 'years',
        by: 'person',
        why: 'no-fit',
      },
    ];

    expect(leftFor(steps).map(({ why }) => why)).toEqual([
      'Your profile doesn’t say how long.',
      'Yours to answer.',
    ]);
  });

  it('says what an assessment is, and that fillfree never does one (SPEC 2.4)', () => {
    const kinds: [string, Assessment][] = [
      ['How would you design a rate limiter?', 'test'],
      ['Take-home task', 'take-home'],
      ['Answer', 'timed'],
      ['Video introduction', 'recorded'],
    ];
    const steps = kinds.map(([label, assessment]): Step => ({
      field: field(label),
      topic: 'question',
      by: 'person',
      why: 'assessment',
      assessment,
    }));

    expect(leftFor(steps).map(({ why }) => why)).toEqual([
      'A test of what you know. fillfree never does these for you.',
      'A take-home task. fillfree never does these for you.',
      'A timed test. fillfree never does these for you.',
      'An answer to record. fillfree never does these for you.',
    ]);
  });

  it('keeps each field’s ID, to point at it on the page', () => {
    const phone = field('Phone');

    expect(leftFor([{ field: phone, topic: 'phone', by: 'person', why: 'missing' }])).toEqual([
      { id: phone.id, label: 'Phone', why: 'Not in your profile.' },
    ]);
  });
});

describe('what an undo says it did', () => {
  it.each([
    [9, 0, 'Emptied 9 fields. What you changed or answered yourself is as it was.'],
    [1, 0, 'Emptied 1 field. What you changed or answered yourself is as it was.'],
    [
      0,
      0,
      'Nothing here was still as fillfree left it. What you changed or answered yourself is as it was.',
    ],
    // What it couldn't empty has a card of its own under it.
    [9, 7, 'Emptied 9 fields.'],
    [0, 7, ''],
  ])('with %i emptied and %i still filled in', (emptied, stillIn, words) => {
    expect(emptiedWords(emptied, stillIn)).toBe(words);
  });

  it('says the jobs and schools it took out after the fields it emptied', () => {
    const rest = 'What you changed or answered yourself is as it was.';
    const some = { jobs: 2, schools: 1 };
    expect(emptiedWords(5, 0, some)).toBe(
      `Emptied 5 fields, and took out 2 jobs and a school. ${rest}`,
    );
    expect(emptiedWords(0, 0, some)).toBe(`Took out 2 jobs and a school. ${rest}`);
    expect(emptiedWords(5, 0, { jobs: 0, schools: 0 })).toBe(`Emptied 5 fields. ${rest}`);
    expect(emptiedWords(0, 1, some)).toBe('Took out 2 jobs and a school.');
  });
});
