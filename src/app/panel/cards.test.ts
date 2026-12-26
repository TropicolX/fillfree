import { describe, expect, it } from 'vitest';
import type { Step } from '../../engine/plan';
import type { Field, FieldOption } from '../../page/snapshot/fields';
import {
  cardNow,
  cardProblem,
  cardsFor,
  dealsCards,
  fitOf,
  keptUnder,
  MOST_BUTTONS,
  problemWith,
} from './cards';

/* The questions a form leaves for the person, as the panel asks them. */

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
const choice = (label: string, more: Partial<FieldOption> = {}): FieldOption => ({
  label,
  value: label,
  chosen: false,
  ...more,
});
const yours = (asked: Field): Step => ({ field: asked, topic: 'unknown', by: 'model' });

/** A list tried with what the profile says, still to do after a run. */
const tried = (words: string, more: Partial<Field> = {}, school = false): Step => ({
  field: field('Asked', { kind: 'combobox', ...more }),
  topic: school ? 'school' : 'field-of-study',
  by: 'code',
  from: 'profile',
  fit: { kind: 'text', text: words, sure: true, ...(school ? { school: true } : {}) },
});

describe('the card for a list that didn’t have what the profile says', () => {
  it('has the list opened for its choices, then searched where it shows none', () => {
    const step = tried('Nautical Science');
    expect(cardsFor([step])[0]).toMatchObject({
      ask: { with: 'opening' },
      why: expect.stringContaining('What your profile has doesn’t fit this field.') as string,
    });
    expect(cardsFor([step], { typed: [step.field.id] })[0]?.ask).toEqual({ with: 'search' });
  });

  it('searches a list of schools, which shows only its first when opened', () => {
    expect(cardsFor([tried('Saltmarsh University', {}, true)])[0]?.ask).toEqual({
      with: 'search',
      school: 'Saltmarsh University',
    });
  });

  it('isn’t dealt for a list that takes several, or for a box the page refused', () => {
    expect(cardsFor([tried('Nautical Science', { limits: { multiple: true } })])).toEqual([]);
    expect(cardsFor([tried('Linnea', { kind: 'text' })])).toEqual([]);
  });
});

describe('the cards for what a form leaves', () => {
  it('asks each question the panel can take an answer to, in the form’s order, with why', () => {
    const steps: Step[] = [
      {
        field: field('Email', { value: 'ada@example.com' }),
        topic: 'email',
        by: 'nobody',
        why: 'filled',
      },
      {
        field: field('Will you now or in the future require visa sponsorship?', {
          kind: 'choice',
          options: [choice('Yes'), choice('No')],
        }),
        topic: 'visa-sponsorship',
        by: 'person',
        why: 'never-guessed',
      },
      { field: field('GitHub', { kind: 'url' }), topic: 'github', by: 'person', why: 'missing' },
      yours(field('Why do you want to work here?', { kind: 'longText' })),
    ];

    // Under each: why it's theirs, where the card's title doesn't say it all, and that the answer
    // is kept, said before it's answered.
    expect(cardsFor(steps).map(({ question, why, ask }) => [question, why, ask.with])).toEqual([
      [
        'Will you now or in the future require visa sponsorship?',
        'fillfree never guesses this. Your answer is saved for next time.',
        'buttons',
      ],
      ['GitHub', 'Not in your profile. Your answer is saved for next time.', 'words'],
      ['Why do you want to work here?', 'Your answer is saved for next time.', 'words'],
    ]);
  });

  it('says an answer is kept only where it is: under words that are one question’s alone', () => {
    const steps: Step[] = [
      yours(field('')),
      yours(field('Line 2', { group: 'Home address' })),
      {
        field: field('line 2:', { group: 'Mailing address' }),
        topic: 'unknown',
        by: 'person',
        why: 'missing',
      },
      // Told by its group's words, where it has none of its own.
      {
        field: field('', { group: 'Pronouns' }),
        topic: 'pronouns',
        by: 'person',
        why: 'never-guessed',
      },
    ];

    expect(steps.map((step) => keptUnder(step, steps))).toEqual([
      undefined,
      undefined,
      undefined,
      'Pronouns',
    ]);
    // A card never says an answer is kept that isn't.
    expect(cardsFor(steps).map(({ question, why }) => [question, why])).toEqual([
      ['A field with no label', ''],
      ['Line 2', ''],
      ['line 2:', 'Not in your profile.'],
      ['Pronouns', 'fillfree never guesses this. Your answer is saved for next time.'],
    ]);
    // A question gone back to is asked by itself, and still told against the whole form.
    expect(cardsFor(steps.slice(1, 2), { form: steps }).map(({ why }) => why)).toEqual(['']);
  });

  it('offers a few choices as buttons and many as a list, never the one that only says to pick', () => {
    const few = [choice('Select…', { value: '' }), choice('Yes'), choice('No')];
    const many = Array.from({ length: MOST_BUTTONS + 1 }, (_, index) =>
      choice(`Choice ${String(index + 1)}`),
    );
    const [first, second, third] = cardsFor([
      yours(field('Open to moving?', { kind: 'select', options: few })),
      yours(field('Where did you hear of us?', { kind: 'select', options: many })),
      yours(field('Pronouns', { kind: 'choice', options: many.slice(0, MOST_BUTTONS) })),
    ]);

    expect(first?.ask).toEqual({ with: 'buttons', choices: [choice('Yes'), choice('No')] });
    expect(second?.ask).toEqual({ with: 'list', choices: many });
    expect(third?.ask.with).toBe('buttons');
  });

  it('takes words a line or several at a time, of the field’s kind, with the most it holds', () => {
    const asks = cardsFor([
      yours(field('Preferred name')),
      yours(field('Phone', { kind: 'tel' })),
      yours(field('Years of experience', { kind: 'number' })),
      yours(field('Anything else?', { kind: 'longText', limits: { maxLength: 500 } })),
      yours(field('About you', { kind: 'editable' })),
    ]).map(({ ask }) => ask);

    expect(asks).toEqual([
      { with: 'words', lines: 'one', type: 'text' },
      { with: 'words', lines: 'one', type: 'tel' },
      { with: 'words', lines: 'one', type: 'number' },
      { with: 'words', lines: 'several', type: 'text', longest: 500 },
      { with: 'words', lines: 'several', type: 'text' },
    ]);
  });

  it('leaves on the page what the panel can’t take an answer to', () => {
    const text = { kind: 'text' as const, text: 'Linnea', sure: true };
    const steps: Step[] = [
      // A time is read as a date, and takes none of a date's forms.
      yours(field('What time can you start?', { kind: 'date', limits: { inputType: 'time' } })),
      // Boxes with no element of their own read: there'd be nothing to press on the page.
      yours(
        field('Which of these have you used?', {
          kind: 'checkboxes',
          value: [],
          options: [choice('Radar'), choice('Sonar')],
        }),
      ),
      // "Pick all that apply", as a list that takes several choices.
      yours(
        field('Which shifts can you work?', {
          kind: 'select',
          options: [choice('Days'), choice('Nights')],
          limits: { multiple: true },
        }),
      ),
      yours(
        field('Which boats have you crewed?', {
          kind: 'listbox',
          options: [choice('Tugs'), choice('Ferries')],
          limits: { multiple: true },
        }),
      ),
      yours(field('Employee ID', { locked: true })),
      // Planned for code and still there after a run: the page didn't take it.
      { field: field('First name'), topic: 'first-name', by: 'code', from: 'profile', fit: text },
    ];

    expect(cardsFor(steps)).toEqual([]);
  });

  it('takes no answer to an assessment, which is done on the page (SPEC 2.4)', () => {
    const theirs = (asked: Field): Step => ({
      field: asked,
      topic: 'question',
      by: 'person',
      why: 'assessment',
      assessment: 'test',
    });

    expect(
      cardsFor([
        theirs(field('How would you design a rate limiter?', { kind: 'longText' })),
        theirs(field('Link to your take-home task', { kind: 'url' })),
      ]),
    ).toEqual([]);
  });

  it('asks for a tick where the form wants a box ticked, and for as many as apply of a group', () => {
    const boxes = [choice('Radar', { id: 'e90' }), choice('Sonar', { id: 'e91' })];
    const steps: Step[] = [
      yours(field('I agree to the privacy notice', { kind: 'checkbox', value: false })),
      {
        field: field('Email me about other jobs', { kind: 'switch', value: false }),
        topic: 'unknown',
        by: 'person',
        why: 'never-guessed',
      },
      yours(
        field('Which of these have you used?', { kind: 'checkboxes', value: [], options: boxes }),
      ),
      // Ticked already, on the page: the person's, and not asked.
      {
        field: field('I accept the terms', { kind: 'checkbox', value: true }),
        topic: 'unknown',
        by: 'nobody',
        why: 'filled',
      },
    ];

    // Nothing of a tick is kept for the next form, so no card says it is, and none is offered
    // an earlier answer.
    const kept = [{ question: 'I agree to the privacy notice', words: 'Ticked' }];
    expect(
      cardsFor(steps, { kept }).map(({ question, ask, why, last }) => [question, ask, why, last]),
    ).toEqual([
      ['I agree to the privacy notice', { with: 'tick', of: 'box' }, '', undefined],
      [
        'Email me about other jobs',
        { with: 'tick', of: 'switch' },
        'fillfree never guesses this.',
        undefined,
      ],
      ['Which of these have you used?', { with: 'ticks', choices: boxes }, '', undefined],
    ]);
    expect(steps.map((step) => keptUnder(step, steps))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('asks a list that keeps its choices off the page by opening it, and as any list once they’re known', () => {
    const shut = field('Country', { kind: 'combobox' });
    const [unopened] = cardsFor([yours(shut)]);
    const [opened] = cardsFor([
      yours({ ...shut, options: [choice('Select…', { value: '' }), choice('Sweden')] }),
    ]);

    expect(unopened?.ask).toEqual({ with: 'opening' });
    expect(opened?.ask).toEqual({ with: 'buttons', choices: [choice('Sweden')] });
    // One that holds something isn't opened, and a list of another kind with nothing to offer
    // has nothing to open.
    expect(cardsFor([yours({ ...shut, value: 'Sweden' })])).toEqual([]);
    expect(cardsFor([yours(field('Country', { kind: 'select' }))])).toEqual([]);
  });

  it('searches a box that lists only what’s typed into it, once opening it showed nothing', () => {
    const port = field('Which port are you nearest?', { kind: 'combobox' });
    const steps = [yours(port)];

    expect(cardsFor(steps)[0]?.ask).toEqual({ with: 'opening' });
    expect(cardsFor(steps, { typed: [port.id] })[0]?.ask).toEqual({ with: 'search' });
    // One that holds something isn't asked, searched or not.
    expect(cardsFor([yours({ ...port, value: 'Dover' })], { typed: [port.id] })).toEqual([]);
    // What was answered last time is offered as words to search for.
    const kept = [{ question: 'Which port are you nearest?', words: 'Dover' }];
    expect(cardsFor(steps, { typed: [port.id], kept })[0]?.last).toEqual({ words: 'Dover' });
  });

  it('asks a date or a month in the browser’s own picker, and keeps a date with a time for the page', () => {
    const picker = field('When can you start a new role?', {
      kind: 'date',
      limits: { inputType: 'text', format: 'MM/DD/YYYY' },
    });
    const asks = cardsFor([
      yours(field('When did you last sail?', { kind: 'date', limits: { inputType: 'date' } })),
      // A site's date picker too: its box for words takes the day as the picker writes one.
      yours(picker),
      yours(field('Graduation month', { kind: 'month', limits: { inputType: 'month' } })),
      yours(field('Interview slot', { kind: 'date', limits: { inputType: 'datetime-local' } })),
      yours(field('Which week suits you?', { kind: 'date', limits: { inputType: 'week' } })),
    ]).map(({ question, ask }) => [question, ask]);

    expect(asks).toEqual([
      ['When did you last sail?', { with: 'words', lines: 'one', type: 'date' }],
      ['When can you start a new role?', { with: 'words', lines: 'one', type: 'date' }],
      ['Graduation month', { with: 'words', lines: 'one', type: 'month' }],
    ]);
    expect(fitOf(yours(picker), '2027-01-15')).toMatchObject({ text: '01/15/2027' });
  });

  it('asks for a file the form wants, of the kinds it says it takes, and says of the resume where fillfree has none', () => {
    const steps: Step[] = [
      {
        field: field('Resume', { kind: 'file', value: [], limits: { accept: '.pdf,.docx' } }),
        topic: 'resume',
        by: 'upload',
      },
      {
        field: field('Cover letter', { kind: 'file', value: [] }),
        topic: 'cover-letter',
        by: 'upload',
      },
      // One the form already holds a file in, and one the person can't change.
      {
        field: field('Resume', { kind: 'file', value: ['cv.pdf'] }),
        topic: 'resume',
        by: 'upload',
      },
      {
        field: field('Transcript', { kind: 'file', value: [], locked: true }),
        topic: 'resume',
        by: 'upload',
      },
    ];

    expect(
      cardsFor(steps, { resumeKept: false }).map(({ question, ask, why }) => [question, ask, why]),
    ).toEqual([
      [
        'Resume',
        { with: 'file', accept: '.pdf,.docx' },
        'fillfree has no file of your resume yet. Choose it here, and fillfree keeps it for the next form too.',
      ],
      ['Cover letter', { with: 'file' }, ''],
    ]);
    // With the resume's file kept, a run attaches it; a card left for it has nothing more to say.
    expect(cardsFor(steps).map(({ why }) => why)).toEqual(['', '']);
    expect(cardNow(steps, [], { resumeKept: false })?.why).toContain('no file of your resume');
  });

  it('says what a question is part of, where the form groups it under other words', () => {
    const cards = cardsFor([
      yours(field('Line 2', { group: 'Home address', hint: 'Flat, suite or floor' })),
      yours(field('', { group: 'Home address' })),
      yours(field('')),
    ]);

    expect(cards.map(({ question, about, hint }) => [question, about, hint])).toEqual([
      ['Line 2', 'Home address', 'Flat, suite or floor'],
      ['Home address', '', ''],
      ['A field with no label', '', ''],
    ]);
    // A hint that only says to choose is no hint: a custom list is often described by its own
    // "Select…".
    const [country] = cardsFor([yours(field('Country', { kind: 'combobox', hint: 'Select...' }))]);
    expect(country?.hint).toBe('');
  });

  it('offers a tone on a delicate question asked in a box, and on no other (SPEC 2.4)', () => {
    const never = (label: string, topic: Step['topic'], more: Partial<Field> = {}): Step => ({
      field: field(label, { kind: 'longText', ...more }),
      topic,
      by: 'person',
      why: 'never-guessed',
    });
    const yesNo = { kind: 'choice' as const, options: [choice('Yes'), choice('No')] };
    const cards = cardsFor([
      never('Please explain any gaps in your employment history.', 'employment-gap'),
      never('Why are you leaving your current role?', 'reason-for-leaving', { kind: 'text' }),
      never('What would you say is your greatest weakness?', 'weakness'),
      never(
        'Is there a health condition or caring need we should plan around?',
        'health-caregiving',
      ),
      never('Do you have any caring responsibilities?', 'health-caregiving', yesNo),
      never('If you have a criminal record, please explain.', 'criminal-record'),
      never('Did you use AI to write any of this application?', 'ai-use'),
      yours(field('Why do you want to work here?', { kind: 'longText' })),
    ]);

    expect(cards.map(({ tone }) => tone)).toEqual([
      'brief and positive',
      'brief and positive',
      'brief and positive',
      'brief and positive',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('keeps each field’s ID, to put the answer in it', () => {
    const asked = field('Preferred name');
    expect(cardsFor([yours(asked)]).map(({ id }) => id)).toEqual([asked.id]);
  });
});

describe('a card’s answer as the field takes it', () => {
  it('is the choice pressed, as it is', () => {
    const no = choice('No', { id: 'e90', value: 'false' });
    const step = yours(field('Open to moving?', { kind: 'choice', options: [choice('Yes'), no] }));

    expect(fitOf(step, no)).toEqual({ kind: 'option', option: no, sure: true });
  });

  it('is their words, trimmed, and nothing where the field can’t take them', () => {
    const short = yours(field('Initials', { limits: { maxLength: 3 } }));
    const count = yours(field('Years of experience', { kind: 'number' }));

    expect(fitOf(short, ' LB ')).toEqual({ kind: 'text', text: 'LB', sure: true });
    // Never cut short to fit.
    expect(fitOf(short, 'Linnea')).toBeUndefined();
    expect(fitOf(short, '   ')).toBeUndefined();
    expect(fitOf(count, '4')).toEqual({ kind: 'text', text: '4', sure: true });
    expect(fitOf(count, 'four')).toBeUndefined();
  });
});

describe('the card the panel shows now', () => {
  it('is the first question it can ask that isn’t set aside, or none', () => {
    const [name, phone] = [field('Preferred name'), field('Phone', { kind: 'tel' })];
    const steps = [yours(field('Resume', { kind: 'file' })), yours(name), yours(phone)];

    expect(cardNow(steps, [])?.question).toBe('Preferred name');
    expect(cardNow(steps, [name.id])?.question).toBe('Phone');
    expect(cardNow(steps, [name.id, phone.id])).toBeUndefined();
    expect(cardNow([], [])).toBeUndefined();
  });

  // DESIGN 6, "The agent's stop for the person's answers".
  it('asks only the questions named, where only some are: those the agent stopped on', () => {
    const [name, phone, site] = [
      field('Preferred name'),
      field('Phone', { kind: 'tel' }),
      field('Website', { kind: 'url' }),
    ];
    const steps = [yours(name), yours(phone), yours(site)];

    expect(cardsFor(steps, { only: [site.id, phone.id] }).map(({ question }) => question)).toEqual([
      'Phone',
      'Website',
    ]);
    expect(cardNow(steps, [phone.id], { only: [site.id, phone.id] })?.question).toBe('Website');
    expect(cardNow(steps, [], { only: [] })).toBeUndefined();
  });

  it('is dealt once a run has had its go, or has nothing to fill, and while the agent’s stop holds the form', () => {
    expect(dealsCards({ run: { state: 'filled' } })).toBe(true);
    expect(dealsCards({ run: { state: 'nothing' } })).toBe(true);
    expect(dealsCards({ run: { state: 'ready' } })).toBe(false);
    expect(dealsCards({ run: { state: 'filling' } })).toBe(false);
    expect(dealsCards({ run: { state: 'ready' }, held: ['e4'] })).toBe(true);
  });
});

describe('why a card’s words can’t go in', () => {
  const why = yours(field('What draws you to working on the water?', { kind: 'longText' }));
  const leftover = { applying: ['Harbour Ferries'], worked: ['Pier Cafe'] };

  it('is that they name another company they’re applying to, where that’s checked', () => {
    expect(cardProblem(why, 'Harbour Ferries, mostly.', leftover)).toMatch(
      /^This names Harbour Ferries, another company you’re applying to\./,
    );
    expect(cardProblem(why, 'Pier Cafe, mostly.', leftover)).toBeUndefined();
    expect(cardProblem(why, 'Harbour Ferries, mostly.', null)).toBeUndefined();
  });

  it('is first that the form can’t take them', () => {
    const short = yours(field('Pronouns', { limits: { maxLength: 5 } }));
    expect(cardProblem(short, 'Harbour Ferries', leftover)).toMatch(/^This field takes 5/);
  });
});

describe('why a form can’t take the date given in a card', () => {
  /** A date as the card writes it: its words held together, so no line ends inside it. */
  const held = (words: string) => words.replaceAll(' ', '\u00a0');
  /** Days said as in a British English browser; the language is the browser's. */
  const GB = 'en-GB';
  const sailed = (limits: Partial<Field['limits']> = {}): Step =>
    yours(
      field('When did you last sail?', { kind: 'date', limits: { inputType: 'date', ...limits } }),
    );

  it('takes a date as the picker gives it, and says a range in words', () => {
    expect(problemWith(sailed(), '2026-11-03')).toBeUndefined();
    expect(problemWith(sailed({ min: '2026-12-01', max: '2027-03-31' }), '2026-11-03', GB)).toBe(
      `This field takes a date from ${held('1 December 2026')} to ${held('31 March 2027')}.`,
    );
    expect(problemWith(sailed({ min: '2026-12-01' }), '2026-11-03', GB)).toBe(
      `This field takes a date no earlier than ${held('1 December 2026')}.`,
    );
    expect(problemWith(sailed({ max: '2026-10-31' }), '2026-11-03', GB)).toBe(
      `This field takes a date no later than ${held('31 October 2026')}.`,
    );
  });

  it('says the range in the browser’s language, as the dashboard says dates', () => {
    const limits = { min: '2026-12-01', max: '2027-03-31' };
    expect(problemWith(sailed(limits), '2026-11-03', 'en-US')).toBe(
      `This field takes a date from ${held('December 1, 2026')} to ${held('March 31, 2027')}.`,
    );
  });

  it('says how a date or a month is written, where a browser gives a plain box for it', () => {
    expect(problemWith(sailed(), 'next Tuesday')).toBe(
      'This field takes a date, written as 2027-03-01.',
    );
    // Words that aren't a date are told how one is written, whatever the form's limits.
    const month = yours(field('Graduation month', { kind: 'month', limits: { min: '2027-01' } }));
    expect(problemWith(month, 'March 2027')).toBe('This field takes a month, written as 2027-03.');
    expect(problemWith(sailed({ min: '2026-12-01' }), '5 December 2026')).toBe(
      'This field takes a date, written as 2027-03-01.',
    );
    // One written as a date, and outside the limits, is told the limits.
    expect(problemWith(month, '2026-11')).toBe(
      `This field takes a month no earlier than ${held('January 2027')}.`,
    );
    expect(problemWith(month, '2027-03')).toBeUndefined();
  });
});

describe('why a form can’t take the words typed in a card', () => {
  it('says nothing of words the field takes, or of a box with none in it', () => {
    expect(problemWith(yours(field('Preferred name')), 'Linnea')).toBeUndefined();
    expect(problemWith(yours(field('Preferred name')), '')).toBeUndefined();
    expect(problemWith(yours(field('Years at sea', { kind: 'number' })), '   ')).toBeUndefined();
    expect(
      problemWith(yours(field('Years at sea', { kind: 'number', limits: { min: '0' } })), '12'),
    ).toBeUndefined();
  });

  it('says how many characters the field takes, and how many theirs is', () => {
    const sign = yours(field('Call sign', { limits: { maxLength: 6 } }));

    expect(problemWith(sign, ' GOLF-KILO-9 ')).toBe(
      'This field takes 6 characters at most. Yours is 11.',
    );
  });

  it.each<[string, Field['limits'], string]>([
    ['lots', {}, 'This field takes a number.'],
    ['61', { min: '0', max: '60' }, 'This field takes a number from 0 to 60.'],
    ['-1', { min: '0' }, 'This field takes a number, 0 or more.'],
    ['61', { min: '', max: '60' }, 'This field takes a number, 60 or less.'],
  ])('says what number the field takes: %s within %o', (typed, limits, said) => {
    expect(problemWith(yours(field('Years at sea', { kind: 'number', limits })), typed)).toBe(said);
  });

  it('says a phone’s box that starts on a calling code takes a number with one', () => {
    const phone = yours(field('Phone number', { kind: 'tel', value: '+47' }));

    expect(problemWith(phone, '912 34 567')).toBe(
      'This field takes a number with its country code, such as +47.',
    );
    expect(problemWith(phone, '+47 912 34 567')).toBeUndefined();
  });

  it('says so plainly when the field takes none of it for a reason it can’t name', () => {
    // A choice asked as words: no option of the list says it.
    const port = yours(field('Port', { kind: 'select', options: [choice('Dover')] }));

    expect(problemWith(port, 'Calais')).toBe(
      'The form doesn’t take that answer here. Change it, or skip and answer on the page.',
    );
  });
});

describe('a question an earlier form asked, on its card', () => {
  const kept = [
    { question: 'Pronouns', words: 'she/her' },
    { question: 'Will you require visa sponsorship?', words: 'no' },
    { question: 'Line 2', words: 'Flat 4' },
    { question: 'Resume', words: 'resume.pdf' },
  ];

  it('comes with what was answered then, told by the question’s words alone', () => {
    const steps: Step[] = [
      yours(field('pronouns:')),
      yours(
        field('Will you require visa sponsorship?', {
          kind: 'choice',
          options: [choice('Yes'), choice('No')],
        }),
      ),
      // Its choices word the answer another way: said, with none of them picked out.
      yours(
        field('PRONOUNS', {
          kind: 'select',
          group: 'About you',
          options: [choice('She'), choice('They')],
        }),
      ),
      yours(field('Your pronouns')),
    ];

    expect(cardsFor(steps.slice(0, 2), { kept }).map(({ last }) => last)).toEqual([
      { words: 'she/her' },
      { words: 'no', choice: 1 },
    ]);
    expect(cardsFor(steps.slice(2), { kept }).map(({ last }) => last)).toEqual([
      { words: 'she/her' },
      undefined,
    ]);
    // With nothing kept, nothing is offered.
    expect(cardsFor(steps).every(({ last }) => last === undefined)).toBe(true);
  });

  it('offers nothing under words two fields share, for a field with none, or for a file', () => {
    const steps: Step[] = [
      yours(field('Line 2', { group: 'Home address' })),
      yours(field('Line 2', { group: 'Mailing address' })),
      yours(field('')),
      { field: field('Resume', { kind: 'file' }), topic: 'resume', by: 'upload' },
    ];

    const cards = cardsFor(steps, {
      kept: [...kept, { question: 'A field with no label', words: 'Thursdays' }],
    });

    expect(cards.map(({ ask, last }) => [ask.with, last])).toEqual([
      ['words', undefined],
      ['words', undefined],
      ['words', undefined],
      ['file', undefined],
    ]);
  });
});
