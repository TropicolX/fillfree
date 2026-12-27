import { describe, expect, it } from 'vitest';
import type { FillResult } from '../page/fill/basics';
import type { Field } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import { heardOn } from '../questions/heard';
import type { Answers } from './plan';
import { codeSteps, runOn, stepsLeft, type FormPage } from './run';
import { fitWords, holdsValue, type Fit } from './fit';

/* A made-up person's answers run through a made-up employer's form, reached as a page is. */

const answers: Answers = {
  profile: Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Harbour work',
    contact: { fullName: 'Linnea Haverkamp', email: 'linnea.h@example.com' },
  }),
  saved: [],
  workIn: null,
};

const field = (id: string, label: string, more: Partial<Field> = {}): Field => ({
  id,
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

/** Waits over at once: a form in memory has changed by the time it's read. */
const noWait = { wait: () => Promise.resolve() };

/**
 * A form held in memory, read and filled as a page is: a fill puts its words, or its option's,
 * in the field, unless `refuse` says why not. What it was asked is kept. With `lists`, it can be
 * asked a shut list's choices, as a page that opens one to read them can; which it was asked
 * for is kept too.
 */
function form(
  fields: Field[],
  refuse: Record<string, FillResult> = {},
  lists?: Record<string, string[]>,
) {
  const asked: { id: string; fit: Fit }[] = [];
  const opened: string[] = [];
  let reads = 0;
  const page: FormPage = {
    read: () => {
      reads += 1;
      return Promise.resolve(fields.map((each) => ({ ...each })));
    },
    fill: (id, fit) => {
      asked.push({ id, fit });
      const refused = refuse[id];
      if (refused !== undefined) return Promise.resolve(refused);
      const target = fields.find((each) => each.id === id);
      if (target === undefined) return Promise.resolve({ done: false, why: 'gone' });
      target.value = fitWords(fit);
      return Promise.resolve({ done: true, value: target.value });
    },
    ...(lists === undefined
      ? {}
      : {
          choices: (id: string) => {
            opened.push(id);
            return Promise.resolve(
              (lists[id] ?? []).map((label) => ({ label, value: label, chosen: false })),
            );
          },
        }),
  };
  return { page, asked, opened, reads: () => reads, fields };
}

const APPLICATION = () => [
  field('e1', 'First name'),
  field('e2', 'Last name'),
  field('e3', 'Email', { kind: 'email' }),
  field('e4', 'Will you now or in the future require visa sponsorship?'),
  field('e5', 'What draws you to working on the water?', { kind: 'longText' }),
];

describe('running a form through its page', () => {
  it('fills what the profile answers, in the form’s order, and says what it left', async () => {
    const { page, asked, reads } = form(APPLICATION());

    const run = await runOn(page, answers, noWait);

    expect(asked.map(({ id, fit }) => [id, fit.kind === 'text' ? fit.text : ''])).toEqual([
      ['e1', 'Linnea'],
      ['e2', 'Haverkamp'],
      ['e3', 'linnea.h@example.com'],
    ]);
    expect(run.filled.map(({ step, value }) => [step.field.label, value])).toEqual([
      ['First name', 'Linnea'],
      ['Last name', 'Haverkamp'],
      ['Email', 'linnea.h@example.com'],
    ]);
    expect(run).toMatchObject({ missed: [], stopped: false });
    expect(run.before).toHaveLength(5);
    // Read once to plan, and after until it holds still: what's left is the person's question and
    // the open one.
    expect(reads()).toBe(3);
    expect(stepsLeft(run.after).map(({ field: left, by }) => [left.label, by])).toEqual([
      ['Will you now or in the future require visa sponsorship?', 'person'],
      ['What draws you to working on the water?', 'model'],
    ]);
  });

  it('tells of each field as it starts and as it’s filled, and waits its pace between two', async () => {
    const { page } = form(APPLICATION());
    const told: string[] = [];

    await runOn(page, answers, {
      ...noWait,
      pace: 100,
      onFilling: (step) => told.push(`filling ${step.field.label}`),
      onFilled: (step, value) => told.push(`filled ${step.field.label}: ${value}`),
      wait: (ms) => {
        told.push(`waited ${String(ms)}`);
        return Promise.resolve();
      },
    });

    expect(told).toEqual([
      'filling First name',
      'filled First name: Linnea',
      'waited 100',
      'filling Last name',
      'filled Last name: Haverkamp',
      'waited 100',
      'filling Email',
      'filled Email: linnea.h@example.com',
      'waited 100',
      // And once more for what those brought up, if anything.
      'waited 400',
    ]);
  });

  it('tells of a school’s list that didn’t have the school, by the choice taken instead', async () => {
    const fields = [
      field('e1', 'School', { kind: 'combobox' }),
      field('e2', 'University', {
        kind: 'select',
        options: ['Fjordside University', 'Other'].map((label) => ({
          label,
          value: label,
          chosen: false,
        })),
      }),
      field('e3', 'Email'),
    ];
    // The first is searched on the page, which says it took the list's choice for one not there.
    const { page } = form(fields, { e1: { done: true, value: 'Other', other: true } });
    const profile = Profile.parse({
      ...answers.profile,
      education: [{ id: 's1', institution: 'Saltmarsh University' }],
    });
    const told: unknown[] = [];

    await runOn(
      page,
      { ...answers, profile },
      {
        ...noWait,
        onFilled: (step, value, more) => told.push([step.field.label, value, more]),
      },
    );

    expect(told).toEqual([
      ['School', 'Other', { other: 'Other' }],
      ['University', 'Other', { other: 'Other' }],
      ['Email', 'linnea.h@example.com', {}],
    ]);
  });

  it('stops before the next field when asked, and says so', async () => {
    const { page, asked } = form(APPLICATION());

    const run = await runOn(page, answers, { ...noWait, stopped: () => asked.length === 1 });

    expect(asked.map(({ id }) => id)).toEqual(['e1']);
    expect(run.stopped).toBe(true);
    expect(run.filled).toHaveLength(1);
    // The rest is still code's to fill, on the next run.
    expect(codeSteps(run.after).map(({ field: left }) => left.label)).toEqual([
      'Last name',
      'Email',
    ]);
  });

  it('goes on past a fill that doesn’t go in, and notes why', async () => {
    // The person typed their last name while the run was on the first.
    const { page, asked } = form(APPLICATION(), { e2: { done: false, why: 'filled' } });
    const told: string[] = [];

    const run = await runOn(page, answers, {
      ...noWait,
      onFilled: (step) => told.push(step.field.label),
    });

    expect(asked.map(({ id }) => id)).toEqual(['e1', 'e2', 'e3']);
    expect(run.missed.map(({ step, why }) => [step.field.label, why])).toEqual([
      ['Last name', 'filled'],
    ]);
    expect(told).toEqual(['First name', 'Email']);
    expect(run.stopped).toBe(false);
  });

  it('with nothing to fill a form with, asks the page to fill nothing', async () => {
    const { page, asked } = form(APPLICATION());

    const run = await runOn(page, { profile: undefined, saved: [], workIn: null }, noWait);

    expect(asked).toEqual([]);
    expect(run.filled).toEqual([]);
    expect(stepsLeft(run.after)).toHaveLength(5);
  });

  it('touches nothing that holds something already', async () => {
    const fields = APPLICATION();
    const [first] = fields;
    if (first !== undefined) first.value = 'Lin';
    const { page, asked } = form(fields);

    await runOn(page, answers, noWait);

    expect(asked.map(({ id }) => id)).toEqual(['e2', 'e3']);
    expect(first?.value).toBe('Lin');
  });
});

/* Lists that hold no options until they're opened, as every list on some sites is. */

const shutList = (id: string, label: string) => field(id, label, { kind: 'combobox' });

const LISTS = () => [
  field('e1', 'First name'),
  shutList('e2', 'Are you willing to relocate?'),
  shutList('e3', 'Gender'),
  shutList('e4', 'How did you hear about this job?'),
  shutList('e5', 'Veteran status'),
];
const CHOICES = {
  e2: ['Yes', 'No'],
  e3: ['Male', 'Female', 'Decline To Self Identify'],
  e4: ['A friend', 'A job board'],
  e5: ['I am not a protected veteran', 'I am a veteran'],
};
const saidOnce: Answers = {
  ...answers,
  saved: [
    { topic: 'moving', choice: 'yes' },
    { topic: 'gender', choice: 'woman' },
  ],
};

describe('a run meeting lists that show their choices only once opened', () => {
  it('opens one the person has a saved answer for, and fills the choice that says it', async () => {
    const { page, asked, opened } = form(LISTS(), {}, CHOICES);
    const told: string[] = [];

    const run = await runOn(page, saidOnce, {
      ...noWait,
      onFilled: (step, value) => told.push(`${step.topic} from ${step.from}: ${value}`),
    });

    // Only the two they've answered are opened: not a question that's theirs whatever it
    // offers, and not one they never saved an answer to.
    expect(opened).toEqual(['e2', 'e3']);
    expect(asked.map(({ id, fit }) => [id, fitWords(fit)])).toEqual([
      ['e1', 'Linnea'],
      ['e2', 'Yes'],
      ['e3', 'Female'],
    ]);
    expect(told).toEqual([
      'first-name from profile: Linnea',
      'relocation from saved: Yes',
      'gender from saved: Female',
    ]);
    expect(stepsLeft(run.after).map(({ field: left }) => left.label)).toEqual([
      'How did you hear about this job?',
      'Veteran status',
    ]);
  });

  it('opens how they heard of a job fillfree found, and chooses the option that says where', async () => {
    const heard = heardOn('lever');
    const { page, asked, opened } = form(
      LISTS(),
      {},
      { ...CHOICES, e4: ['A friend', 'A job board', 'Northwind’s own site'] },
    );
    const told: string[] = [];

    await runOn(page, heard === undefined ? saidOnce : { ...saidOnce, heard }, {
      ...noWait,
      onFilled: (step, value) => told.push(`${step.topic} from ${step.from}: ${value}`),
    });

    expect(opened).toEqual(['e2', 'e3', 'e4']);
    expect(asked.map(({ id, fit }) => [id, fitWords(fit)])).toContainEqual([
      'e4',
      'Northwind’s own site',
    ]);
    expect(told).toContain('how-heard from job: Northwind’s own site');
  });

  it('leaves a list to the person when none of its choices says their answer', async () => {
    const { page, asked, opened } = form(
      LISTS(),
      {},
      { ...CHOICES, e3: ['Prefer to self-describe'] },
    );

    const run = await runOn(page, saidOnce, noWait);

    expect(opened).toEqual(['e2', 'e3']);
    expect(asked.map(({ id }) => id)).toEqual(['e1', 'e2']);
    expect(run.filled).toHaveLength(2);
    expect(run.missed).toEqual([]);
  });

  it('opens no list on a page that can’t, and none that holds a choice already', async () => {
    const plain = form(LISTS());
    await runOn(plain.page, saidOnce, noWait);
    expect(plain.asked.map(({ id }) => id)).toEqual(['e1']);

    const fields = LISTS();
    const relocate = fields[1];
    if (relocate !== undefined) relocate.value = 'No';
    const chosen = form(fields, {}, CHOICES);
    await runOn(chosen.page, saidOnce, noWait);
    expect(chosen.opened).toEqual(['e3']);
    expect(relocate?.value).toBe('No');
  });

  it('stops before opening the next list, as before the next fill', async () => {
    const { page, asked, opened } = form(LISTS(), {}, CHOICES);

    const run = await runOn(page, saidOnce, { ...noWait, stopped: () => asked.length === 1 });

    expect(opened).toEqual([]);
    expect(asked.map(({ id }) => id)).toEqual(['e1']);
    expect(run.stopped).toBe(true);
  });
});

/* A form that asks for the resume as a file, on a site that reads the file itself. */

const RESUME = { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' };
const withResume: Answers = { ...answers, resume: RESUME };

const withPhone = (phone: string): Answers => ({
  ...withResume,
  profile: answers.profile && {
    ...answers.profile,
    contact: { ...answers.profile.contact, phone },
  },
});

const fileField = (id: string, label: string, accept?: string) =>
  field(id, label, { kind: 'file', value: [], limits: accept === undefined ? {} : { accept } });

/**
 * A form in memory that takes a file: attaching puts the file's name in its field. With
 * `siteWrites`, the site then reads the file itself and writes those values into the form, not
 * at once but by the second read after, as a site that takes a moment does.
 */
function formWithFile(
  fields: Field[],
  { siteWrites = {}, refuse }: { siteWrites?: Record<string, string>; refuse?: FillResult } = {},
) {
  const did: string[] = [];
  let readsSince: number | undefined;
  const page: FormPage = {
    read: () => {
      if (readsSince !== undefined && (readsSince += 1) === 2) {
        for (const [id, value] of Object.entries(siteWrites)) {
          const target = fields.find((each) => each.id === id);
          if (target !== undefined) target.value = value;
        }
      }
      return Promise.resolve(fields.map((each) => ({ ...each })));
    },
    fill: (id, fit, over) => {
      did.push(over === undefined ? `fill ${id}` : `fill ${id} over ${over}`);
      const target = fields.find((each) => each.id === id);
      if (target === undefined || fit.kind !== 'text') {
        return Promise.resolve({ done: false, why: 'gone' });
      }
      // As the page does: nothing in a field is replaced but exactly the words given as `over`.
      if (holdsValue(target) && target.value !== over) {
        return Promise.resolve({ done: false, why: 'filled' });
      }
      target.value = fit.text;
      return Promise.resolve({ done: true, value: fit.text });
    },
    attach: (id, file) => {
      did.push(`attach ${file.name} to ${id}`);
      if (refuse !== undefined) return Promise.resolve(refuse);
      const target = fields.find((each) => each.id === id);
      if (target !== undefined) target.value = [file.name];
      readsSince = 0;
      return Promise.resolve({ done: true, value: file.name });
    },
  };
  return { page, did, fields };
}

const WITH_FILE = () => [
  field('e1', 'First name'),
  field('e2', 'Email', { kind: 'email' }),
  fileField('e3', 'Resume/CV', '.pdf,.docx'),
  fileField('e4', 'Cover letter'),
];

/**
 * A form whose site sends each file off as it's put in, and shows none in its box until `after`
 * more reads: how many times it was read since the last one.
 */
function sendsFilesOff(fields: Field[], after: number) {
  const { page } = formWithFile(fields);
  const shown = new Map<string, string>();
  const seen = { reads: 0 };
  const sending: FormPage = {
    ...page,
    read: () => {
      seen.reads += 1;
      return Promise.resolve(
        fields.map((each) => ({
          ...each,
          ...(shown.has(each.id) && seen.reads > after
            ? { value: [shown.get(each.id) ?? ''] }
            : {}),
        })),
      );
    },
    attach: (id, file) => {
      shown.set(id, file.name);
      seen.reads = 0;
      return Promise.resolve({ done: true, value: file.name });
    },
  };
  return { page: sending, seen };
}

/** What a run left to do on a form, by its fields' labels. */
const leftOn = (run: { after: Parameters<typeof stepsLeft>[0] }) =>
  stepsLeft(run.after).map((step) => step.field.label);

describe('a run on a form that asks for the resume as a file', () => {
  it('attaches the resume first, then fills, and tells of it', async () => {
    const { page, did } = formWithFile(WITH_FILE());
    const told: string[] = [];

    const run = await runOn(page, withResume, {
      ...noWait,
      onAttached: (step, name) => told.push(`attached ${name} to ${step.field.label}`),
    });

    // The resume before anything else, and never the cover letter: that isn't a resume.
    expect(did).toEqual(['attach linnea-haverkamp.pdf to e3', 'fill e1', 'fill e2']);
    expect(told).toEqual(['attached linnea-haverkamp.pdf to Resume/CV']);
    expect(run.attached).toMatchObject({ name: 'linnea-haverkamp.pdf' });
    expect(stepsLeft(run.after).map(({ field: left }) => left.label)).toEqual(['Cover letter']);
  });

  it('waits for what the site writes from the file, and puts the profile’s words over exactly that', async () => {
    // The site reads the resume itself and puts a name in, a moment after the file arrives.
    const { page, did, fields } = formWithFile(WITH_FILE(), {
      siteWrites: { e1: 'Name From The Resume' },
    });
    const waited: number[] = [];

    const run = await runOn(page, withResume, {
      wait: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });

    // The field was empty when the run began, so the name in it is the site's reading, and the
    // profile's, which the person checked, goes in over exactly that.
    expect(did).toEqual([
      'attach linnea-haverkamp.pdf to e3',
      'fill e1 over Name From The Resume',
      'fill e2',
    ]);
    expect(fields[0]?.value).toBe('Linnea');
    expect(run.filled.map(({ step }) => step.field.id)).toEqual(['e1', 'e2']);
    // Read until two reads running held the same: changed at the second read, the same at the
    // third, with a wait before each of those two. The last is after the fills, for what they
    // brought up.
    expect(waited).toEqual([400, 400, 400]);
  });

  it('leaves what the site wrote where the profile has nothing for it, and anything there before the run', async () => {
    const { page, did, fields } = formWithFile(
      [
        { ...field('e1', 'First name'), value: 'Lin' },
        field('e2', 'Email', { kind: 'email' }),
        field('e5', 'Pronouns'),
        fileField('e3', 'Resume/CV', '.pdf'),
      ],
      { siteWrites: { e1: 'Name From The Resume', e5: 'she/her' } },
    );

    await runOn(page, withResume, noWait);

    expect(did).toEqual(['attach linnea-haverkamp.pdf to e3', 'fill e2']);
    // What the person had typed isn't taken for the site's; the pronouns aren't the profile's.
    expect(fields.map(({ value }) => value)).toEqual([
      'Name From The Resume',
      'linnea.h@example.com',
      'she/her',
      ['linnea-haverkamp.pdf'],
    ]);
  });

  it.each([
    // The box's code goes on to a number as the site reads the file, or comes with it.
    ['its box started on a calling code', '+47', '+47 21 00 00 00', '+44 7700 900123'],
    ['its box started empty', '', '+47 21 00 00 00', '+44 7700 900123'],
    ['the site put a calling code in it', '', '+47', '+44 7700 900123'],
  ])('fills the profile’s number where %s', async (_what, starts, writes, phone) => {
    const { page, fields } = formWithFile(
      [field('e1', 'Phone', { kind: 'tel', value: starts }), fileField('e3', 'Resume/CV', '.pdf')],
      { siteWrites: { e1: writes } },
    );

    await runOn(page, withPhone(phone), noWait);

    expect(fields[0]?.value).toBe(phone);
  });

  it.each([
    ['+47', '+47 21 00 00 00'],
    ['', '+47'],
  ])(
    'puts no number without a calling code over one, from “%s” to “%s”',
    async (starts, writes) => {
      const { page, did } = formWithFile(
        [
          field('e1', 'Phone', { kind: 'tel', value: starts }),
          fileField('e3', 'Resume/CV', '.pdf'),
        ],
        { siteWrites: { e1: writes } },
      );

      await runOn(page, withPhone('07700 900123'), noWait);

      expect(did).toEqual(['attach linnea-haverkamp.pdf to e3']);
    },
  );

  it.each([
    ['fillfree kept no file', answers, WITH_FILE()],
    [
      'the input doesn’t take such a file',
      withResume,
      [field('e1', 'First name'), fileField('e3', 'Resume/CV', '.docx')],
    ],
    [
      'the input holds a file already',
      withResume,
      [field('e1', 'First name'), { ...fileField('e3', 'Resume/CV'), value: ['mine.pdf'] }],
    ],
  ])('attaches nothing when %s', async (_why, said, fields) => {
    const { page, did } = formWithFile(fields);

    const run = await runOn(page, said, noWait);

    expect(did.filter((each) => each.startsWith('attach'))).toEqual([]);
    expect(run.attached).toBeUndefined();
  });

  it('notes a file the page turned down, and goes on to fill', async () => {
    const { page, did } = formWithFile(WITH_FILE(), { refuse: { done: false, why: 'refused' } });

    const run = await runOn(page, withResume, noWait);

    expect(run.attached).toMatchObject({ why: 'refused' });
    expect(did).toEqual(['attach linnea-haverkamp.pdf to e3', 'fill e1', 'fill e2']);
  });

  it('attaches nothing once stopped, or on a page that can’t attach', async () => {
    const stopped = formWithFile(WITH_FILE());
    const run = await runOn(stopped.page, withResume, { ...noWait, stopped: () => true });
    expect(stopped.did).toEqual([]);
    expect(run.stopped).toBe(true);

    const plain = form(WITH_FILE());
    await runOn(plain.page, withResume, noWait);
    expect(plain.asked.map(({ id }) => id)).toEqual(['e1', 'e2']);
  });
});

const LETTER = {
  name: 'Linnea Haverkamp, cover letter, Practice Studio.pdf',
  type: 'application/pdf',
  data: 'JVBERgD/gAo=',
};
const withLetter: Answers = {
  ...withResume,
  coverLetter: { file: LETTER, words: 312, changed: false },
};

describe('a run on a form that asks for a cover letter as a file', () => {
  it('attaches the letter kept for this job after the resume, once, then fills', async () => {
    const { page, did } = formWithFile([
      ...WITH_FILE(),
      fileField('e5', 'Anything else? Cover letter, portfolio'),
    ]);
    const told: string[] = [];

    const run = await runOn(page, withLetter, {
      ...noWait,
      onAttached: (step, name) => told.push(`attached ${name} to ${step.field.label}`),
    });

    expect(did).toEqual([
      'attach linnea-haverkamp.pdf to e3',
      `attach ${LETTER.name} to e4`,
      'fill e1',
      'fill e2',
    ]);
    expect(told).toEqual([
      'attached linnea-haverkamp.pdf to Resume/CV',
      `attached ${LETTER.name} to Cover letter`,
    ]);
    expect(run.letter).toMatchObject({ name: LETTER.name });
    expect(run.attached).toMatchObject({ name: 'linnea-haverkamp.pdf' });
    // Both file inputs ask for a cover letter: it goes in the first, and the second is theirs.
    expect(stepsLeft(run.after).map(({ field: left }) => left.label)).toEqual([
      'Anything else? Cover letter, portfolio',
    ]);
  });

  it('attaches the letter on a form with no resume to give', async () => {
    const { page, did } = formWithFile(WITH_FILE());

    const run = await runOn(page, { ...answers, coverLetter: withLetter.coverLetter }, noWait);

    expect(did).toEqual([`attach ${LETTER.name} to e4`, 'fill e1', 'fill e2']);
    expect(run.attached).toBeUndefined();
    expect(run.letter).toMatchObject({ name: LETTER.name });
  });

  it.each([
    ['no letter was kept for this job', withResume, WITH_FILE()],
    [
      'the input doesn’t take a PDF',
      withLetter,
      [field('e1', 'First name'), fileField('e4', 'Cover letter', '.docx')],
    ],
    [
      'the input holds a file already',
      withLetter,
      [field('e1', 'First name'), { ...fileField('e4', 'Cover letter'), value: ['mine.pdf'] }],
    ],
  ])('attaches no letter when %s', async (_why, said, fields) => {
    const { page, did } = formWithFile(fields);

    const run = await runOn(page, said, noWait);

    expect(did.filter((each) => each.includes('cover letter'))).toEqual([]);
    expect(run.letter).toBeUndefined();
  });

  it('notes a letter the page turned down, and goes on to fill', async () => {
    const { page, did } = formWithFile(
      [field('e1', 'First name'), fileField('e4', 'Cover letter')],
      { refuse: { done: false, why: 'refused' } },
    );

    const run = await runOn(page, withLetter, noWait);

    expect(run.letter).toMatchObject({ why: 'refused' });
    expect(did).toEqual([`attach ${LETTER.name} to e4`, 'fill e1']);
  });

  it('waits for a file the site is still sending off, so it isn’t asked for again', async () => {
    const both = sendsFilesOff([...WITH_FILE(), fileField('e5', 'Another resume')], 9);

    // A second box for one is still to do: only as many files as went in are waited on.
    expect(leftOn(await runOn(both.page, withLetter, noWait))).toEqual(['Another resume']);
    expect(both.seen.reads).toBe(10);

    const letter = sendsFilesOff([fileField('e4', 'Cover letter')], 9);
    expect(leftOn(await runOn(letter.page, withLetter, noWait))).toEqual([]);
  });

  it('waits no more than a form takes to settle, and not at all once stopped', async () => {
    const never = sendsFilesOff([fileField('e3', 'Resume/CV', '.pdf,.docx')], Infinity);

    expect(leftOn(await runOn(never.page, withResume, noWait))).toEqual(['Resume/CV']);
    // Two to see it settle, one as the run ends, and one each 400 ms for six seconds.
    expect(never.seen.reads).toBe(18);

    let asked = 0;
    const stopping = sendsFilesOff([fileField('e3', 'Resume/CV', '.pdf,.docx')], Infinity);
    await runOn(stopping.page, withResume, { ...noWait, stopped: () => (asked += 1) > 1 });
    expect(stopping.seen.reads).toBe(3);

    // Nor for one the page turned down: there's nothing on its way.
    const turned = sendsFilesOff([fileField('e3', 'Resume/CV', '.pdf,.docx')], Infinity);
    const attach = () => Promise.resolve({ done: false, why: 'refused' } as const);
    await runOn({ ...turned.page, attach }, withResume, noWait);
    expect(turned.seen.reads).toBe(2);
  });

  it('attaches no letter once stopped after the resume, and keeps the resume’s word', async () => {
    const { page, did } = formWithFile(WITH_FILE());
    let asked = 0;

    // Stopped at the second ask: the resume went in at the first.
    const run = await runOn(page, withLetter, { ...noWait, stopped: () => (asked += 1) > 1 });

    expect(did).toEqual(['attach linnea-haverkamp.pdf to e3']);
    expect(run.stopped).toBe(true);
    expect(run.attached).toMatchObject({ name: 'linnea-haverkamp.pdf' });
    expect(run.letter).toBeUndefined();
  });
});
