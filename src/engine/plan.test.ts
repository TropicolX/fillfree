import { describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { Profile, type ProfileInput } from '../profiles/profile';
import { heardOn } from '../questions/heard';
import { CAREERS_PAGE_ELSEWHERE } from '../questions/heard-languages';
import { forTheModel, plan, type Answers, type Step } from './plan';
import { HEARD_ASKED } from './question-set-languages';
import { fitWords } from './fit';
import { mayOpen } from './run';

/* A made-up person applying through a made-up company's form, as an ATS lays one out. */

const profileOf = (more: Partial<ProfileInput> = {}): Profile =>
  Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Fleet planning',
    contact: {
      fullName: 'Linnea Haverkamp',
      email: 'linnea.h@example.com',
      phone: '+46 70 123 45 67',
      location: { city: 'Ystad', country: 'Sweden' },
    },
    links: [{ id: 'l1', kind: 'linkedin', url: 'https://www.linkedin.com/in/linnea-example' }],
    ...more,
  });

const saved: Standing[] = [
  { topic: 'work', country: 'US', choice: 'yes' },
  { topic: 'elsewhere', choice: 'sponsor' },
  { topic: 'gender', choice: 'woman' },
  { topic: 'veteran', choice: 'no' },
  { topic: 'salary', choice: 'per-job', range: null },
];

const answers = (more: Partial<Answers> = {}): Answers => ({
  profile: profileOf(),
  saved,
  workIn: ['US'],
  ...more,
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
const options = (...labels: string[]): FieldOption[] =>
  labels.map((label) => ({ label, value: label, chosen: false }));
const yesNo = { kind: 'choice' as const, options: options('Yes', 'No') };

/** What happens to each field, by its label, as "code: Linnea" or "person (never-guessed)". */
const outcomes = (steps: readonly Step[]) =>
  Object.fromEntries(
    steps.map((step) => {
      const what =
        step.by === 'code'
          ? `code: ${fitWords(step.fit)}`
          : step.by === 'person' || step.by === 'nobody'
            ? `${step.by} (${step.why})`
            : step.by;
      return [step.field.label, what];
    }),
  );

const form = [
  field('First name'),
  field('Last name'),
  field('Email', { kind: 'email' }),
  field('Phone', { kind: 'tel' }),
  field('LinkedIn profile', { kind: 'url' }),
  field('Resume/CV', { kind: 'file' }),
  field('Are you legally authorized to work in the United States?', yesNo),
  field('Will you now or in the future require sponsorship for employment visa status?', yesNo),
  field('Why do you want to work here?', { kind: 'longText' }),
  field('How did you hear about us?', { kind: 'select', options: options('LinkedIn', 'A friend') }),
  field('Gender', { kind: 'select', options: options('Man', 'Woman', 'Decline to self-identify') }),
  field('Veteran status', {
    kind: 'choice',
    options: options('I am a protected veteran', 'I am not a protected veteran'),
  }),
  field('Salary expectations'),
  field('Requisition ID', { locked: true, value: 'R-1042' }),
  field('Preferred name', { value: 'Lin' }),
  // A list showing its placeholder holds nothing yet, though its value is the placeholder's words.
  field('Country', {
    kind: 'select',
    value: 'Select…',
    options: [
      { label: 'Select…', value: '', chosen: true },
      { label: 'Sweden', value: 'SE', chosen: false },
    ],
  }),
];

describe('planning a form', () => {
  it('fills a form in another language, telling half a name by the other half beside it', () => {
    const german = [
      field('Vorname'),
      field('Name'),
      field('E-Mail', { kind: 'email' }),
      field('Telefon'),
      field('Wohnort'),
      field('Lebenslauf', { kind: 'file' }),
      field('Verfügbar ab'),
      field('Gehaltsvorstellung'),
    ];
    expect(outcomes(plan(german, answers()))).toEqual({
      Vorname: 'code: Linnea',
      Name: 'code: Haverkamp',
      'E-Mail': 'code: linnea.h@example.com',
      Telefon: 'code: +46 70 123 45 67',
      Wohnort: 'code: Ystad',
      Lebenslauf: 'upload',
      'Verfügbar ab': 'person (never-guessed)',
      Gehaltsvorstellung: 'person (never-guessed)',
    });
  });

  it('fills what the profile and saved answers say, and leaves only the open questions to a model', () => {
    const steps = plan(form, answers());
    expect(outcomes(steps)).toEqual({
      'First name': 'code: Linnea',
      'Last name': 'code: Haverkamp',
      Email: 'code: linnea.h@example.com',
      Phone: 'code: +46 70 123 45 67',
      'LinkedIn profile': 'code: https://www.linkedin.com/in/linnea-example',
      'Resume/CV': 'upload',
      'Are you legally authorized to work in the United States?': 'code: Yes',
      // No country named: theirs to answer, never a model's.
      'Will you now or in the future require sponsorship for employment visa status?':
        'person (never-guessed)',
      'Why do you want to work here?': 'model',
      // Where fillfree didn't find the job, only they know: never a model's guess.
      'How did you hear about us?': 'person (missing)',
      Gender: 'code: Woman',
      'Veteran status': 'code: I am not a protected veteran',
      // "Decide per job".
      'Salary expectations': 'person (never-guessed)',
      'Requisition ID': 'nobody (locked)',
      'Preferred name': 'nobody (filled)',
      Country: 'code: Sweden',
    });
    expect(forTheModel(steps)).toBe(1);
  });

  it('says where fillfree found the job, in a box or as the option that says it', () => {
    const heard = heardOn('greenhouse');
    const asked = [
      field('How did you hear about us?'),
      field('Where did you see this role?', {
        kind: 'select',
        options: options('A friend', 'A job board', 'Northwind’s own site'),
      }),
      field('How did you find this job?', {
        kind: 'choice',
        options: options('LinkedIn', 'Other'),
      }),
      // Its choices show only once it's open: a run opens it (`mayOpen`).
      field('Where did you find this role?', { kind: 'combobox' }),
    ];

    const steps = plan(asked, answers(heard === undefined ? {} : { heard }));
    expect(outcomes(steps)).toEqual({
      'How did you hear about us?': 'code: Your careers page',
      'Where did you see this role?': 'code: Northwind’s own site',
      // No option says it: theirs.
      'How did you find this job?': 'person (no-fit)',
      'Where did you find this role?': 'person (no-fit)',
    });
    expect(steps.map((step) => (step.by === 'code' ? step.from : step.by))).toEqual([
      'job',
      'job',
      'person',
      'person',
    ]);
  });

  it('says where fillfree found the job in the language it’s asked in', () => {
    const heard = heardOn('greenhouse');
    const asked = [
      field('How did you hear about us?'),
      field('Comment avez-vous entendu parler de ce poste ?'),
      field('Wie sind Sie auf uns aufmerksam geworden?'),
      field('¿Cómo te enteraste de esta vacante?'),
    ];
    expect(outcomes(plan(asked, answers(heard === undefined ? {} : { heard })))).toEqual({
      'How did you hear about us?': 'code: Your careers page',
      'Comment avez-vous entendu parler de ce poste ?': 'code: Votre page carrières',
      'Wie sind Sie auf uns aufmerksam geworden?': 'code: Ihre Karriereseite',
      '¿Cómo te enteraste de esta vacante?': 'code: Su página de empleo',
    });

    // Every way of asking it in the set, each in its own language.
    const each = Object.entries(HEARD_ASKED).flatMap(([language, questions]) =>
      questions.map(
        (question) =>
          [
            question,
            `code: ${CAREERS_PAGE_ELSEWHERE[language as keyof typeof CAREERS_PAGE_ELSEWHERE]}`,
          ] as const,
      ),
    );
    const steps = plan(
      each.map(([question]) => field(question)),
      answers(heard === undefined ? {} : { heard }),
    );
    expect(outcomes(steps)).toEqual(Object.fromEntries(each));
  });

  it('finds the option that says where fillfree found the job in a list in another language', () => {
    const heard = heardOn('greenhouse');
    const asked = [
      field('Comment avez-vous entendu parler de ce poste ?', {
        kind: 'select',
        options: options('Site d’emploi', 'Site carrières de Northwind', 'Cooptation', 'Autre'),
      }),
      field('Wie sind Sie auf uns aufmerksam geworden?', {
        kind: 'choice',
        options: options('Online-Jobbörse', 'Unternehmenswebsite', 'Empfehlung'),
      }),
      field('Hoe heb je over ons gehoord?', {
        kind: 'select',
        options: options('Vacaturesite', 'Via een kennis', 'Anders'),
      }),
    ];
    expect(outcomes(plan(asked, answers(heard === undefined ? {} : { heard })))).toEqual({
      'Comment avez-vous entendu parler de ce poste ?': 'code: Site carrières de Northwind',
      'Wie sind Sie auf uns aufmerksam geworden?': 'code: Unternehmenswebsite',
      // No option says it: theirs.
      'Hoe heb je over ons gehoord?': 'person (no-fit)',
    });
  });

  it('says how they heard from where fillfree found the job, never from an answer kept elsewhere', () => {
    const heard = heardOn('greenhouse');
    // Kept from other forms, in each of these two's words.
    const kept = [
      { question: 'How did you hear about us?', words: 'A friend' },
      { question: 'How did you hear about this job?', words: 'A friend' },
    ];
    const asked = [
      field('How did you hear about us?'),
      field('How did you hear about this job?', { kind: 'combobox' }),
    ];

    // Found by fillfree: the box says so, and the list is left for a run to open.
    expect(
      outcomes(plan(asked, answers({ kept, ...(heard === undefined ? {} : { heard }) }))),
    ).toEqual({
      'How did you hear about us?': 'code: Your careers page',
      'How did you hear about this job?': 'person (no-fit)',
    });
    // Lined up by the person: their own answer, kept for that question, fills it.
    expect(outcomes(plan(asked.slice(0, 1), answers({ kept })))).toEqual({
      'How did you hear about us?': 'code: A friend',
    });
  });

  it('asks a model nothing for a form of standard fields and saved answers alone', () => {
    const standard = form.filter((each) =>
      ['First name', 'Email', 'Phone', 'Gender', 'Veteran status'].includes(each.label),
    );
    expect(forTheModel(plan(standard, answers()))).toBe(0);
  });

  it('never sends a never-guessed question to a model, saved answer or none', () => {
    const steps = plan(form, answers({ saved: [], workIn: null }));
    for (const step of steps.filter((each) => each.by === 'model')) {
      expect(['question', 'unknown']).toContain(step.topic);
    }
    expect(outcomes(steps)).toMatchObject({
      'Are you legally authorized to work in the United States?': 'person (never-guessed)',
      Gender: 'person (never-guessed)',
      'Veteran status': 'person (never-guessed)',
    });
  });

  it('says the range they saved where a salary is asked as one number, in bands or by the hour', () => {
    const asked = [
      field('Salary expectations'),
      field('Expected salary', { kind: 'number' }),
      field('Salary band', { kind: 'select', options: options('£40k–£50k', '£50k–£60k') }),
      field('Desired hourly rate'),
      field('Gender', { kind: 'number' }),
    ];
    const range = { currency: 'GBP', min: 45_000, max: 55_000, per: 'year' as const };
    const savedIn = (standing: Standing) =>
      plan(asked, answers({ saved: [standing] })).map((step) =>
        step.by === 'person' && step.why !== 'assessment' ? step.saved : step.by,
      );
    const said = '£45,000 to £55,000 a year';
    expect(savedIn({ topic: 'salary', choice: 'range', range })).toEqual([
      ...['code', said, said, said, undefined],
    ]);
    expect(savedIn({ topic: 'salary', choice: 'per-job', range: null })).toEqual([
      ...[undefined, undefined, undefined, undefined, undefined],
    ]);
  });

  it('leaves what they earn now, and when the job they have began, to the person', () => {
    const range = { currency: 'GBP', min: 45_000, max: 55_000, per: 'year' as const };
    const steps = plan(
      [
        field('Current salary'),
        field('Current salary, in figures', { kind: 'number' }),
        field('Aktuelles Gehalt', { kind: 'number' }),
        field('What are your current salary expectations?'),
        field('Current job start date'),
        field('Earliest start date'),
      ],
      answers({
        saved: [
          { topic: 'salary', choice: 'range', range },
          { topic: 'start', choice: 'two-weeks', date: null },
        ],
      }),
    );
    expect(outcomes(steps)).toEqual({
      'Current salary': 'person (never-guessed)',
      'Current salary, in figures': 'person (never-guessed)',
      'Aktuelles Gehalt': 'person (never-guessed)',
      'What are your current salary expectations?': 'code: £45,000 to £55,000 a year',
      'Current job start date': 'person (never-guessed)',
      'Earliest start date': 'code: In two weeks',
    });
    expect(steps.filter((step) => 'saved' in step)).toEqual([]);
  });

  it('leaves a start asked with its end to the person, and opens no list for it', () => {
    const saved = answers({ saved: [{ topic: 'start', choice: 'two-weeks', date: null }] });
    const list = { kind: 'combobox' } as const;
    const steps = plan(
      [
        field('Start date', { ...list, id: 'then' }),
        field('End date', { ...list, id: 'left' }),
        field('Start date', { id: 'next' }),
        field('Start date', { ...list, id: 'next list' }),
        field('Full name'),
        field('Started', { id: 'said otherwise' }),
        field('Ended', { id: 'its end' }),
      ],
      saved,
    );
    expect(
      steps.filter(({ topic }) => topic !== 'full-name').map(({ field: { id }, by }) => [id, by]),
    ).toEqual([
      ['then', 'person'],
      ['left', 'model'],
      ['next', 'code'],
      ['next list', 'person'],
      ['said otherwise', 'model'],
      ['its end', 'model'],
    ]);
    const opened = steps.filter((step) => mayOpen(step, saved));
    expect(opened.map(({ field: { id } }) => id)).toEqual(['next list']);
  });

  it('gives an assessment to the person, never to a model, a saved or kept answer, the profile or a file', () => {
    const assessments = [
      field('How would you design a rate limiter?', { kind: 'longText' }),
      field('Your solution to the brief', { kind: 'longText' }),
      field('Upload your completed assignment', { kind: 'file' }),
      field('Video introduction', { kind: 'url' }),
      field('Answer', { kind: 'longText', hint: 'This test has a time limit.' }),
    ];
    // An answer kept from another form in the same words isn't put in either.
    const kept = [{ question: 'Your solution to the brief', words: 'See my repository.' }];

    const steps = plan([...form, ...assessments], answers({ kept }));

    expect(
      steps.slice(form.length).map((step) => (step.by === 'person' ? step : undefined)),
    ).toMatchObject([
      { why: 'assessment', assessment: 'test' },
      { why: 'assessment', assessment: 'take-home' },
      { why: 'assessment', assessment: 'take-home' },
      { why: 'assessment', assessment: 'recorded' },
      { why: 'assessment', assessment: 'timed' },
    ]);
    // The model is left the form's one open question, as it was without them.
    expect(forTheModel(steps)).toBe(forTheModel(plan(form, answers({ kept }))));
    // One they've done already is left as it is, as anything filled is.
    expect(
      outcomes(
        plan(
          [field('Video introduction', { kind: 'url', value: 'https://example.com/v' })],
          answers(),
        ),
      ),
    ).toEqual({ 'Video introduction': 'nobody (filled)' });
  });

  it('asks the person for what the profile doesn’t hold, or the field can’t take', () => {
    const steps = plan(
      [
        field('Current company'),
        field('Country', { kind: 'select', options: options('Norway', 'Denmark') }),
      ],
      answers(),
    );
    expect(outcomes(steps)).toEqual({
      'Current company': 'person (missing)',
      Country: 'person (no-fit)',
    });
    expect(
      outcomes(plan([field('Email', { kind: 'email' })], answers({ profile: undefined }))),
    ).toEqual({
      Email: 'person (missing)',
    });
  });

  it('asks for a phone number where its box starts on a calling code and it has none, or it’s too long', () => {
    const why = (phone: string, more: Partial<Field> = {}) => {
      const { profile } = answers();
      const person = profile && { ...profile, contact: { ...profile.contact, phone } };
      const box = field('Phone', { kind: 'tel', value: '+47', ...more });
      return outcomes(plan([box], answers({ profile: person })))['Phone'];
    };
    expect(why('07700 900123')).toBe('person (no-code)');
    expect(why('+44 7700 900123', { limits: { maxLength: 9 } })).toBe('person (no-fit)');
    expect(why('+44 7700 900123')).toMatch(/^code/);
  });

  it('sends a place to a typeahead with its parts, and to a text box as one line', () => {
    const [list, box] = plan(
      [field('Current location', { kind: 'combobox' }), field('Location')],
      answers(),
    );

    // A list of the site's own places is searched by the town and picked from by its parts.
    expect(list).toMatchObject({
      by: 'code',
      fit: {
        kind: 'text',
        text: 'Ystad, Sweden',
        place: { city: 'Ystad', region: '', country: 'Sweden' },
      },
    });
    expect(box).toMatchObject({ by: 'code' });
    expect(box && 'fit' in box ? box.fit : undefined).toEqual({
      kind: 'text',
      text: 'Ystad, Sweden',
      sure: true,
    });
  });

  it('sends a city to a list of places with its parts, and to a text box as the town alone', () => {
    const [list, box] = plan(
      [field('Location (City)', { kind: 'combobox' }), field('City')],
      answers(),
    );

    // Greenhouse's "Location (City)" offers "Ystad, Skåne, Sweden": it's picked by the parts.
    expect(list).toMatchObject({
      topic: 'city',
      by: 'code',
      fit: { kind: 'text', text: 'Ystad', place: { city: 'Ystad', region: '', country: 'Sweden' } },
    });
    expect(box && 'fit' in box ? box.fit : undefined).toEqual({
      kind: 'text',
      text: 'Ystad',
      sure: true,
    });
  });

  it('marks a fill unsure when the profile’s value is', () => {
    const steps = plan(
      [field('First name')],
      answers({ profile: profileOf({ contact: { fullName: 'Ines van der Brugge' } }) }),
    );
    expect(steps[0]).toMatchObject({ by: 'code', fit: { text: 'Ines', sure: false } });
  });

  describe('a years question, answered from the resume’s dates (SPEC 4.14: never overstate)', () => {
    // Two whole years with radar by December 2026: since December 2024, in the job they're in.
    const withRadar = answers({
      profile: profileOf({
        experience: [
          {
            id: 'j1',
            company: 'Harbour Ferries',
            title: 'Deck officer',
            start: '2024-12',
            end: null,
            current: true,
            highlights: ['Plotted every crossing on the radar'],
          },
        ],
        skills: [{ id: 's1', name: 'Sonar' }],
      }),
      today: new Date(Date.UTC(2026, 11, 3)),
    });

    it('answers with the years they have, though the question asks for 3 or more', () => {
      const asked = 'How many years of radar experience do you have? We ask for 3 or more years.';
      const steps = plan(
        [
          field(asked),
          field('Years of experience with radar', {
            kind: 'select',
            options: options('Less than 1 year', '1-2 years', '3-5 years', '6+ years'),
          }),
          field('Do you have 1+ years of experience with radar?', yesNo),
          // A colon after it, and a yes or no in a box.
          field('Years of radar experience:'),
          field('Do you have at least 1 year of experience with radar?'),
        ],
        withRadar,
      );

      expect(outcomes(steps)).toEqual({
        [asked]: 'code: 2',
        'Years of experience with radar': 'code: 1-2 years',
        'Do you have 1+ years of experience with radar?': 'code: Yes',
        'Years of radar experience:': 'code: 2',
        'Do you have at least 1 year of experience with radar?': 'code: Yes',
      });
    });

    it('leaves their internships out of the range where the question does', () => {
      const withIntern = answers({
        profile: profileOf({
          experience: [
            {
              id: 'j1',
              company: 'Harbour Ferries',
              title: 'Deck intern',
              start: '2019-07',
              end: '2020-07',
            },
            {
              id: 'j2',
              company: 'Harbour Ferries',
              title: 'Deck officer',
              start: '2020-07',
              end: '2022-07',
            },
          ],
        }),
        today: new Date(Date.UTC(2026, 11, 3)),
      });
      const ranges = { kind: 'select' as const, options: options('1-2 years', '3-4 years') };
      const without =
        'How many years of professional experience do you have (excluding internships)?';
      const all = 'How many years of professional experience do you have?';
      const steps = plan([field(without, ranges), field(all, ranges)], withIntern);
      expect(outcomes(steps)).toEqual({ [without]: 'code: 1-2 years', [all]: 'code: 3-4 years' });
    });

    it('counts the years every profile gives, though the one in use leaves the skill out', () => {
      // SPEC 4.14's shared box: one profile leaves Python out, another says 3 years.
      const ferries = profileOf({
        name: 'Ferries',
        experience: [
          {
            id: 'j1',
            company: 'Harbour Ferries',
            title: 'Deck officer',
            start: '2022-01',
            end: null,
            current: true,
          },
        ],
      });
      const software = profileOf({
        name: 'Software',
        experience: [
          {
            id: 'j2',
            company: 'Northwind Freight',
            title: 'Developer',
            start: '2018-01',
            end: '2021-01',
            highlights: ['Wrote the routing service in Python'],
          },
        ],
      });
      const both = [
        { ...ferries, id: 'p1' },
        { ...software, id: 'p2' },
      ];
      const asked = 'How many years of Python do you have?';
      const today = new Date(Date.UTC(2026, 11, 3));

      for (const profile of both) {
        const steps = plan([field(asked)], answers({ profile, profiles: both, today }));
        expect(outcomes(steps), profile.name).toEqual({ [asked]: 'code: 3' });
      }
      const alone = plan([field(asked)], answers({ profile: both[0], today }));
      expect(outcomes(alone)).toEqual({ [asked]: 'person (missing)' });
    });

    it('leaves to them a yes they haven’t the years for, and what the resume can’t date, never to a model', () => {
      const steps = plan(
        [
          field('Do you have 3+ years of experience with radar?', yesNo),
          // In the skills list only: no dates.
          field('How many years of experience do you have with Sonar?'),
          field('I have 3+ years of experience with radar', { kind: 'checkbox' }),
          field('Do you have at least 3 years of experience with radar?'),
        ],
        withRadar,
      );

      expect(outcomes(steps)).toEqual({
        'Do you have 3+ years of experience with radar?': 'person (no-fit)',
        'How many years of experience do you have with Sonar?': 'person (missing)',
        'I have 3+ years of experience with radar': 'person (no-fit)',
        'Do you have at least 3 years of experience with radar?': 'person (no-fit)',
      });
      expect(forTheModel(steps)).toBe(0);
    });

    it('leaves years in the kind of role to them, never to a model, as code can’t tell which jobs count', () => {
      const ranges = { kind: 'select' as const, options: options('1-2 years', '3-4 years') };
      const role = 'How many years of experience do you have in this type of role?';
      const relevant = 'How many years of relevant experience do you have?';
      const steps = plan([field(role, ranges), field(relevant)], withRadar);

      expect(outcomes(steps)).toEqual({
        [role]: 'person (missing)',
        [relevant]: 'person (missing)',
      });
      expect(forTheModel(steps)).toBe(0);
    });
  });

  describe('whether they have worked at the company, from the jobs on their resume', () => {
    const coastal = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
    const before = 'Have you ever worked for Coastal Crossings, as an employee or a contractor?';
    const agency = 'Have you ever worked for a government agency?';
    const yesNoSelect = { ...yesNo, kind: 'select' as const };
    const elsewhere = profileOf({
      experience: [
        {
          id: 'j1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
      ],
    });

    it('answers no where no job is at it, never asking a model, and leaves another company’s', () => {
      const steps = plan(
        [field(before, yesNoSelect), field(agency, yesNoSelect)],
        answers({ profile: elsewhere, company: coastal }),
      );
      expect(outcomes(steps)).toEqual({ [before]: 'code: No', [agency]: 'model' });
    });

    it('answers yes where a job on their resume is at it', () => {
      const profile = profileOf({
        experience: [
          {
            id: 'j1',
            company: 'Coastal Crossings Ltd',
            title: 'Deckhand',
            start: '2016',
            end: '2018',
          },
        ],
      });
      const steps = plan([field(before, yesNoSelect)], answers({ profile, company: coastal }));
      expect(outcomes(steps)).toEqual({ [before]: 'code: Yes' });
    });

    it('leaves it to them with no resume to go by', () => {
      const steps = plan(
        [field(before, yesNoSelect)],
        answers({ profile: undefined, company: coastal }),
      );
      expect(outcomes(steps)).toEqual({ [before]: 'person (missing)' });
    });
  });

  describe('with the answers the person kept from forms, where the fill uses them', () => {
    const record = field('Have you ever been convicted of a criminal offence?', yesNo);
    const kept = [
      { question: 'Have you ever been convicted of a criminal offence?', words: 'No' },
      { question: 'Mobile number', words: '+46 70 123 45 67' },
      { question: 'Will you consent to a background check?', words: 'Sometimes' },
      { question: 'Start date', words: '2027-03-01' },
    ];

    it('fills a question only the person can answer with what they kept for it', () => {
      const mobile = field('Mobile number:', { kind: 'tel' });

      const steps = plan(
        [record, mobile],
        answers({ profile: profileOf({ contact: { fullName: 'Linnea Haverkamp' } }), kept }),
      );

      expect(outcomes(steps)).toEqual({
        'Have you ever been convicted of a criminal offence?': 'code: No',
        'Mobile number:': 'code: +46 70 123 45 67',
      });
      // Each says it was kept from a form, naming no company where its words named none.
      expect(steps[0]).toMatchObject({ by: 'code', from: 'saved', kept: {} });
      expect(steps[1]).toMatchObject({ by: 'code', from: 'saved', kept: {} });
      expect(steps[1]).not.toHaveProperty('kept.company');
    });

    it('fills an open question with what they kept for it, as it was but for the company’s name, and leaves one with none to the model (SPEC 2.4)', () => {
      const why = field('Why do you want to work here?', { kind: 'longText' });
      const crossing = field('Describe a crossing you planned.', { kind: 'longText' });
      const approved = [
        {
          question: 'Why do you want to work here?',
          words: 'Harbour Ferries runs the routes I grew up on, and I want to keep them running.',
          company: 'Harbour Ferries',
          entryId: 'answer-why',
        },
      ];
      const coastal = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };

      const steps = plan([why, crossing], answers({ kept: approved, company: coastal }));

      expect(outcomes(steps)).toEqual({
        'Why do you want to work here?':
          'code: Coastal Crossings runs the routes I grew up on, and I want to keep them running.',
        'Describe a crossing you planned.': 'model',
      });
      // Kept from a form, for the company its words named, by the entry that keeps it.
      expect(steps[0]).toMatchObject({
        by: 'code',
        from: 'saved',
        kept: { company: 'Harbour Ferries', entryId: 'answer-why' },
      });
      // Where the fill doesn't use them, as the side panel's doesn't, the model drafts it.
      expect(plan([why], answers({ company: coastal }))[0]).toMatchObject({ by: 'model' });
    });

    it('leaves it to the person where the fill doesn’t use them, or what was kept doesn’t fit', () => {
      const check = field('Will you consent to a background check?', yesNo);

      expect(outcomes(plan([record], answers()))).toEqual({
        'Have you ever been convicted of a criminal offence?': 'person (never-guessed)',
      });
      expect(outcomes(plan([check], answers({ kept })))).toEqual({
        'Will you consent to a background check?': 'person (never-guessed)',
      });
    });

    it('puts none where another field of the form is asked in the same words, nor ticks a box with one', () => {
      // A form asking "Pronouns" twice, under two headings: one kept answer isn't both's, nor is a
      // kept "No" an answer to a box of the same words.
      const contact = field('Pronouns', { group: 'About you' });
      const referee = field('Pronouns', { group: 'How we address you' });
      const agree = field('Have you ever been convicted of a criminal offence?', {
        kind: 'checkbox',
      });

      expect(
        plan(
          [contact, referee, agree],
          answers({ kept: [...kept, { question: 'Pronouns', words: 'she/her' }] }),
        ).map((step) => step.by),
      ).toEqual(['person', 'person', 'person']);
    });

    it('puts this company’s name for the one it names, and leaves it to them where that’s unknown', () => {
      const start = field('When could you start?');
      const named = [
        {
          question: 'When could you start?',
          words: 'Two weeks after Harbour Ferries makes an offer.',
          company: 'Harbour Ferries',
        },
      ];
      const company = (name?: string, ...names: string[]) => ({
        ...(name === undefined ? {} : { name }),
        names: [...(name === undefined ? [] : [name]), ...names],
      });

      expect(
        outcomes(plan([start], answers({ kept: named, company: company('Coastal Crossings') }))),
      ).toEqual({
        'When could you start?': 'code: Two weeks after Coastal Crossings makes an offer.',
      });
      expect(
        outcomes(
          plan([start], answers({ kept: named, company: company(undefined, 'harbour-ferries') })),
        ),
      ).toEqual({
        'When could you start?': 'code: Two weeks after Harbour Ferries makes an offer.',
      });
      expect(plan([start], answers({ kept: named }))[0]).toMatchObject({ by: 'person' });
      // Where they've worked there, what they say of it may be their past: it's theirs to change.
      const back = profileOf({
        experience: [
          {
            id: 'j1',
            company: 'Harbour Ferries Ltd',
            title: 'Deckhand',
            start: '2021-04',
            end: '2024-03',
            current: false,
            highlights: [],
          },
        ],
      });
      expect(
        plan(
          [start],
          answers({ profile: back, kept: named, company: company('Coastal Crossings') }),
        )[0],
      ).toMatchObject({ by: 'person' });
      expect(
        plan(
          [start],
          answers({ kept: named, company: company(undefined, 'coastal-crossings') }),
        )[0],
      ).toMatchObject({ by: 'person' });
    });

    it('never fills one that names another company they’re applying to, but one they’ve worked at', () => {
      const why = field('When could you start?');
      const kept = (words: string) => [{ question: 'When could you start?', words }];
      const theirs = { applying: ['Harbour Ferries', 'Coastal Crossings'], worked: ['Pier Cafe'] };
      const company = { name: 'Coastal Crossings', names: ['Coastal Crossings'] };
      const filled = (words: string, more: Partial<Answers> = { theirs, company }) =>
        plan([why], answers({ kept: kept(words), ...more }))[0]?.by;

      expect(filled('Once Harbour Ferries’s season ends.')).toBe('person');
      expect(filled('Once Pier Cafe closes, as Coastal Crossings asks.')).toBe('code');
      // Unchecked where whose names count aren't known.
      expect(filled('Once Harbour Ferries’s season ends.', { company })).toBe('code');
      // A list of the form's own, though its choices show only once it's opened, names it.
      const heard = field('How did you hear about us?', { kind: 'combobox', options: [] });
      const picked = [
        { question: 'How did you hear about us?', words: 'Harbour Ferries newsletter' },
      ];
      expect(plan([heard], answers({ kept: picked, theirs, company }))[0]).toMatchObject({
        by: 'code',
        fit: { kind: 'text', text: 'Harbour Ferries newsletter' },
      });
    });

    it('never puts one into a past job’s group, where the same words ask about that job', () => {
      const started = field('Start date', { group: 'Work experience 1' });

      const steps = plan([started], answers({ profile: profileOf({ experience: [] }), kept }));

      expect(steps[0]).toMatchObject({ by: 'person' });
    });
  });
});

describe('a list that asks for the school', () => {
  const profile = profileOf({ education: [{ id: 's1', institution: 'Saltmarsh University' }] });
  const planned = (more: Partial<Field>) => plan([field('School', more)], answers({ profile }))[0];

  it('is searched for it where it only shows some of its choices', () => {
    expect(planned({ kind: 'combobox', options: options('Fjordside University') })).toMatchObject({
      by: 'code',
      fit: { kind: 'text', text: 'Saltmarsh University', school: true },
    });
  });

  it('gets its “Other” where it shows them all and doesn’t have the school', () => {
    const choices = options('Fjordside University', 'Other');
    expect(planned({ kind: 'select', options: choices })).toMatchObject({
      by: 'code',
      fit: { kind: 'option', option: { label: 'Other' }, sure: false, other: true },
    });
  });

  it('is the person’s where one of them could be the school', () => {
    const choices = options('University of Saltmarsh', 'Other');
    expect(planned({ kind: 'select', options: choices })).toMatchObject({
      by: 'person',
      why: 'no-fit',
    });
  });
});
