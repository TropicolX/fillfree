import { describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { listCouldTake, savedFit } from './saved-fit';
import { fitWords } from './fit';

/* What a made-up person saved on "answer once". */
const saved: Standing[] = [
  { topic: 'work', country: 'KE', choice: 'yes' },
  { topic: 'elsewhere', choice: 'sponsor' },
  { topic: 'moving', choice: 'no' },
  { topic: 'gender', choice: 'woman' },
  { topic: 'ethnicity', choice: 'not-say' },
  { topic: 'disability', choice: 'not-say' },
  { topic: 'veteran', choice: 'no' },
];
const workIn = ['KE'];

const asked = (label: string, labels: string[], more: Partial<Field> = {}): Field => ({
  id: 'e1',
  kind: 'choice',
  label,
  group: '',
  hint: '',
  value: '',
  options: labels.map((each, index): FieldOption => ({
    id: `o${String(index)}`,
    label: each,
    value: each,
    chosen: false,
  })),
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const picked = (field: Field, topic: Parameters<typeof savedFit>[1], answers = saved) => {
  const fitted = savedFit(field, topic, answers, workIn);
  return fitted === undefined ? undefined : fitWords(fitted);
};

describe('a never-guessed question answered from saved answers', () => {
  it('answers the right to work as a yes or a no, by the country asked about', () => {
    const yesNo = ['Yes', 'No'];
    expect(
      picked(asked('Are you legally authorized to work in Kenya?', yesNo), 'work-authorization'),
    ).toBe('Yes');
    expect(
      picked(asked('Are you legally authorized to work in Canada?', yesNo), 'work-authorization'),
    ).toBe('No');
    expect(
      picked(
        asked('Will you now or in the future require sponsorship to work in Canada?', yesNo),
        'visa-sponsorship',
      ),
    ).toBe('Yes');
    // The question, and its country, can be the group's, as a fieldset's legend asks it.
    expect(
      picked(
        asked('', [], { kind: 'text', group: 'Do you require sponsorship to work in Kenya?' }),
        'visa-sponsorship',
      ),
    ).toBe('No');
  });

  it('declines whether they are transgender where they declined their gender, and no more', () => {
    const trans = asked('Are you a person of transgender experience?', [
      'Yes',
      'No',
      'I don’t wish to answer',
    ]);
    const declined: Standing[] = [{ topic: 'gender', choice: 'not-say' }];
    expect(picked(trans, 'transgender', declined)).toBe('I don’t wish to answer');
    // Their gender itself says nothing about it, though a choice holds its word: theirs to answer.
    expect(picked(trans, 'transgender')).toBeUndefined();
    const named = asked('Do you identify as transgender?', [
      'Yes, I am a trans woman',
      'Yes, I am a trans man',
      'No',
    ]);
    expect(picked(named, 'transgender')).toBeUndefined();
    const box = asked('Do you identify as transgender?', [], { kind: 'text' });
    expect(picked(box, 'transgender')).toBeUndefined();
  });

  it('answers whether they would move for a job', () => {
    expect(picked(asked('Are you willing to relocate?', ['Yes', 'No']), 'relocation')).toBe('No');
  });

  it('picks the self-ID option that says it, a whole label before one that holds it', () => {
    expect(
      picked(
        asked('Gender', [
          'Man',
          'Woman',
          'Transgender woman',
          'Non-binary',
          'Decline to self-identify',
        ]),
        'gender',
      ),
    ).toBe('Woman');
    expect(picked(asked('Sex', ['Male', 'Female', 'I don’t wish to answer']), 'gender')).toBe(
      'Female',
    );
    // In a text field, the words they chose.
    expect(picked(asked('Gender', [], { kind: 'text' }), 'gender')).toBe('Woman');
  });

  it('declines in the form’s own words', () => {
    expect(
      picked(
        asked('Race / Ethnicity', [
          'Hispanic or Latino',
          'White',
          'Two or more races',
          'I don’t wish to answer',
        ]),
        'ethnicity',
      ),
    ).toBe('I don’t wish to answer');
    expect(
      picked(
        asked('Disability status', [
          'Yes, I have a disability (or previously had a disability)',
          'No, I do not have a disability and have not had one in the past',
          'I do not want to answer',
        ]),
        'disability',
      ),
    ).toBe('I do not want to answer');
  });

  it('reads disability and veteran status from the sentences forms use', () => {
    const veteran = asked('Veteran status', [
      'I identify as one or more of the classifications of protected veteran',
      'I am not a protected veteran',
      'I don’t wish to answer',
    ]);
    expect(picked(veteran, 'veteran-status')).toBe('I am not a protected veteran');
    // Being a veteran isn't being a protected one: that's theirs to say.
    const isVeteran: Standing[] = [{ topic: 'veteran', choice: 'yes' }];
    expect(picked(veteran, 'veteran-status', isVeteran)).toBeUndefined();
    const workday = asked('Veteran status', [
      'I identify as one or more of the classifications of protected veteran',
      'I am a veteran, but I am not a protected veteran',
      'I am not a protected veteran',
    ]);
    expect(picked(workday, 'veteran-status')).toBe('I am not a protected veteran');
    expect(picked(workday, 'veteran-status', isVeteran)).toBeUndefined();
    expect(
      picked(asked('Are you a protected veteran?', ['Yes', 'No']), 'veteran-status', isVeteran),
    ).toBeUndefined();
    // In a text field too.
    expect(
      picked(
        asked('Are you a protected veteran?', [], { kind: 'text' }),
        'veteran-status',
        isVeteran,
      ),
    ).toBeUndefined();
    // Asked only whether they're a veteran, they've said.
    expect(picked(asked('Are you a veteran?', ['Yes', 'No']), 'veteran-status', isVeteran)).toBe(
      'Yes',
    );
    expect(
      picked(
        asked('Military service', ['I am a veteran', 'I am not a veteran']),
        'veteran-status',
        isVeteran,
      ),
    ).toBe('I am a veteran');
    expect(
      picked(
        asked('Disability', [
          'I have a disability',
          'I do not have a disability',
          'Prefer not to say',
        ]),
        'disability',
        [{ topic: 'disability', choice: 'yes' }],
      ),
    ).toBe('I have a disability');
  });

  it('leaves it to the person when nothing saved says it, or no one option does', () => {
    expect(
      picked(asked('Have you ever been convicted of a felony?', ['Yes', 'No']), 'criminal-record'),
    ).toBeUndefined();
    expect(picked(asked('Gender', ['Lilac', 'Teal']), 'gender')).toBeUndefined();
    expect(
      picked(asked('Gender', ['Woman', 'Man', 'Prefer not to say']), 'gender', [
        { topic: 'gender', choice: 'not-say' },
      ]),
    ).toBe('Prefer not to say');
    // Two ways of declining: which one is theirs to pick.
    expect(
      picked(asked('Ethnicity', ['Decline to self-identify', 'I prefer not to say']), 'ethnicity'),
    ).toBeUndefined();
    expect(picked(asked('Gender', ['Woman', 'Man'], { locked: true }), 'gender')).toBeUndefined();
  });
});

describe('a start date and a salary from saved answers', () => {
  // 10 March 2026, in the person's own time.
  const today = new Date(2026, 2, 10);
  const starting = (choice: 'now' | 'two-weeks' | 'month' | 'date', date: string | null = null) => [
    { topic: 'start', choice, date } as Standing,
  ];
  const start = (field: Field, answers: Standing[], from = today) => {
    const fitted = savedFit(field, 'start-date', answers, null, from);
    return fitted === undefined ? undefined : fitWords(fitted);
  };
  const dateField = asked('Available start date', [], { kind: 'date' });

  it('writes the day in a date field: today, two weeks on, a month on, or the day picked', () => {
    expect(start(dateField, starting('now'))).toBe('2026-03-10');
    expect(start(dateField, starting('two-weeks'))).toBe('2026-03-24');
    expect(start(dateField, starting('month'))).toBe('2026-04-10');
    expect(start(dateField, starting('date', '2026-05-04'))).toBe('2026-05-04');
    // A day picked that has since passed is asked about again, in any field.
    expect(start(dateField, starting('date', '2026-03-01'))).toBeUndefined();
    expect(
      start(asked('When could you start?', [], { kind: 'text' }), starting('date', '2026-03-01')),
    ).toBeUndefined();
    // Today itself is still to come.
    expect(start(dateField, starting('date', '2026-03-10'))).toBe('2026-03-10');
    // A month on from 31 January is the end of February, not March.
    expect(start(dateField, starting('month'), new Date(2026, 0, 31))).toBe('2026-02-28');
    expect(start(asked('Start month', [], { kind: 'month' }), starting('now'))).toBe('2026-03');
    // Before the page's own earliest day, it doesn't fit.
    expect(
      start(asked('Start', [], { kind: 'date', limits: { min: '2026-04-01' } }), starting('now')),
    ).toBeUndefined();
  });

  it('writes the day in a box for words that asks for a date, as it asks', () => {
    // A date picker's box, as Ashby asks when someone can start: it keeps only a day it reads.
    const picker = asked('When can you start a new role?', [], {
      kind: 'date',
      limits: { inputType: 'text', format: 'MM/DD/YYYY' },
    });
    expect(start(picker, starting('two-weeks'))).toBe('03/24/2026');
    expect(start(picker, starting('date', '2026-05-04'))).toBe('05/04/2026');
    // A plain box whose placeholder says how a date is written.
    const written = (format: string) =>
      asked('Earliest start', [], { kind: 'text', limits: { format } });
    expect(start(written('DD/MM/YYYY'), starting('month'))).toBe('10/04/2026');
    expect(start(written('MM/YYYY'), starting('now'))).toBe('03/2026');
  });

  it('picks the option that says it, and writes the words in a text field', () => {
    const notice = asked('Notice period', [
      'Immediately',
      'Within 2 weeks',
      '1 month',
      'More than a month',
    ]);
    expect(start(notice, starting('now'))).toBe('Immediately');
    expect(start(notice, starting('two-weeks'))).toBe('Within 2 weeks');
    expect(start(notice, starting('month'))).toBe('1 month');
    // A day they picked has no option to say it.
    expect(start(notice, starting('date', '2026-05-04'))).toBeUndefined();
    // An option comparing isn't the time they gave, even as the only one with its words; "within"
    // holds it.
    expect(
      start(asked('Notice', ['Immediately', '1 week', 'More than 2 weeks']), starting('two-weeks')),
    ).toBeUndefined();
    expect(
      start(
        asked('Notice', ['Immediately', 'Less than 1 month', 'More than 3 months']),
        starting('month'),
      ),
    ).toBeUndefined();
    const written = asked('When could you start?', [], { kind: 'text' });
    expect(start(written, starting('now'))).toBe('Right away');
    // The day in the browser's language, as the page it's filled on is read in it.
    const may4 = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(
      new Date(2026, 4, 4),
    );
    expect(start(written, starting('date', '2026-05-04'))).toBe(`From ${may4}`);
  });

  it('writes a salary range in words, and leaves a number, a band or "per job" to the person', () => {
    const range: Standing[] = [
      {
        topic: 'salary',
        choice: 'range',
        range: { currency: 'GBP', min: 45000, max: 55000, per: 'year' },
      },
    ];
    const salary = (field: Field, answers = range) => {
      const fitted = savedFit(field, 'salary', answers, null, today);
      return fitted === undefined ? undefined : fitWords(fitted);
    };
    expect(salary(asked('Salary expectations', [], { kind: 'text' }))).toBe(
      '£45,000 to £55,000 a year',
    );
    expect(salary(asked('Expected salary', [], { kind: 'number' }))).toBeUndefined();
    expect(salary(asked('Salary band', ['£40k–£50k', '£50k–£60k']))).toBeUndefined();
    expect(
      salary(asked('Salary expectations', [], { kind: 'text' }), [
        { topic: 'salary', choice: 'per-job', range: null },
      ]),
    ).toBeUndefined();
  });
});

describe('whether a list could take what the person saved', () => {
  const shut = (label: string): Field => ({ ...asked(label, []), kind: 'combobox' });

  it('says so by the topic', () => {
    expect(listCouldTake(shut('Gender'), 'gender', saved, workIn)).toBe(true);
    expect(listCouldTake(shut('Are you willing to relocate?'), 'relocation', saved, workIn)).toBe(
      true,
    );
    expect(listCouldTake(shut('Expected salary'), 'salary', saved, workIn)).toBe(false);
    expect(listCouldTake(shut('Gender'), 'gender', [], workIn)).toBe(false);
  });

  it('not for a salary, a day they picked, or a protected veteran: no choice could say them', () => {
    const could = (label: string, topic: Parameters<typeof listCouldTake>[1], answer: Standing) =>
      listCouldTake(shut(label), topic, [answer], workIn);

    expect(
      could('Expected salary', 'salary', { topic: 'salary', choice: 'per-job', range: null }),
    ).toBe(false);
    expect(
      could('Expected salary', 'salary', {
        topic: 'salary',
        choice: 'range',
        range: { currency: 'GBP', min: 45_000, max: 55_000, per: 'year' },
      }),
    ).toBe(false);
    expect(
      could('Earliest start date', 'start-date', {
        topic: 'start',
        choice: 'date',
        date: '2027-03-03',
      }),
    ).toBe(false);
    expect(
      could('Earliest start date', 'start-date', {
        topic: 'start',
        choice: 'two-weeks',
        date: null,
      }),
    ).toBe(true);
    expect(
      could('Are you a protected veteran?', 'veteran-status', { topic: 'veteran', choice: 'yes' }),
    ).toBe(false);
    expect(could('Veteran status', 'veteran-status', { topic: 'veteran', choice: 'yes' })).toBe(
      true,
    );
    expect(
      could('Are you a protected veteran?', 'veteran-status', { topic: 'veteran', choice: 'no' }),
    ).toBe(true);
  });

  it('for the right to work, only when the question names one country they’ve answered for', () => {
    const question = (label: string) =>
      listCouldTake(shut(label), 'visa-sponsorship', saved, workIn);

    expect(question('Will you need sponsorship to work in Kenya?')).toBe(true);
    // Everywhere else, they said they'd need it.
    expect(question('Will you need sponsorship to work in Germany?')).toBe(true);
    // No country named: it's theirs to answer, so no list is opened for it.
    expect(question('Will you now or in the future need sponsorship to work there?')).toBe(false);
    expect(
      listCouldTake(
        shut('Will you need sponsorship to work in Kenya?'),
        'visa-sponsorship',
        saved,
        null,
      ),
    ).toBe(false);
  });
});
