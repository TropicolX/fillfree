import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import { entriesAdded, entriesToAdd, numberedOf } from './entries';
import { plan, type Answers, type Step } from './plan';
import { fitWords } from './fit';

/* A made-up person's jobs and schools, asked about a part at a time in numbered groups. */

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Fleet planning',
  contact: {
    fullName: 'Linnea Haverkamp',
    email: 'linnea.h@example.com',
    location: { city: 'Ystad', country: 'Sweden' },
  },
  experience: [
    {
      id: 'x1',
      title: 'Harbour Pilot',
      company: 'Practice Studio',
      location: 'Trelleborg',
      start: '2021-04',
      current: true,
      summary: 'Brought ferries into a tidal harbour.',
    },
    {
      id: 'x2',
      title: 'Deckhand',
      company: 'Ystad Ferries',
      start: '2017',
      end: '2021',
      highlights: ['Kept the night log', 'Trained new crew'],
    },
  ],
  education: [
    {
      id: 's1',
      institution: 'Example Maritime Academy',
      degree: 'BSc',
      field: 'Nautical Science',
      start: '2013',
      end: '2017',
    },
  ],
});

const answers: Answers = { profile, saved: [], workIn: null };

let ids = 0;
const field = (label: string, group: string, more: Partial<Field> = {}): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
  label,
  group,
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

/** What happens to each field, as "Work Experience 2 / Company: code: Ystad Ferries". */
const outcomes = (steps: readonly Step[]) =>
  steps.map((step) => {
    const what =
      step.by === 'code'
        ? `code: ${fitWords(step.fit)}`
        : step.by === 'person' || step.by === 'nobody'
          ? `${step.by} (${step.why})`
          : step.by;
    return `${step.field.group} / ${step.field.label}: ${what}`;
  });

describe('a numbered group', () => {
  it('is a job’s or a school’s by its words, with its number', () => {
    expect(numberedOf(field('Company', 'Work Experience 1'))).toEqual({ kind: 'job', number: 1 });
    expect(numberedOf(field('Company', 'Employment History 3'))).toEqual({
      kind: 'job',
      number: 3,
    });
    expect(numberedOf(field('Company', 'Experience #2'))).toEqual({ kind: 'job', number: 2 });
    expect(numberedOf(field('School', 'Education 2'))).toEqual({ kind: 'school', number: 2 });
  });

  it('is none for a group with no number, another group, or none', () => {
    expect(numberedOf(field('Company', 'Work Experience'))).toBeUndefined();
    expect(numberedOf(field('Company', 'References 1'))).toBeUndefined();
    expect(numberedOf(field('Company', ''))).toBeUndefined();
  });
});

describe('a numbered job or school, planned', () => {
  it('fills each group from the profile’s entry of its number, a part by its label', () => {
    const steps = plan(
      [
        field('Job Title', 'Work Experience 1'),
        field('Company', 'Work Experience 1'),
        field('Location', 'Work Experience 1'),
        field('Role Description', 'Work Experience 1', { kind: 'longText' }),
        field('Job Title', 'Work Experience 2'),
        field('Company', 'Work Experience 2'),
        field('Role Description', 'Work Experience 2', { kind: 'longText' }),
        field('School or University', 'Education 1'),
        field('Degree', 'Education 1'),
        field('Field of Study', 'Education 1'),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / Job Title: code: Harbour Pilot',
      'Work Experience 1 / Company: code: Practice Studio',
      'Work Experience 1 / Location: code: Trelleborg',
      'Work Experience 1 / Role Description: code: Brought ferries into a tidal harbour.',
      'Work Experience 2 / Job Title: code: Deckhand',
      'Work Experience 2 / Company: code: Ystad Ferries',
      // No summary: the bullets, a line each.
      'Work Experience 2 / Role Description: code: Kept the night log\nTrained new crew',
      'Education 1 / School or University: code: Example Maritime Academy',
      'Education 1 / Degree: code: BSc',
      'Education 1 / Field of Study: code: Nautical Science',
    ]);
    expect(steps.map((step) => step.topic)).toEqual([
      ...Array<string>(7).fill('work-history'),
      ...Array<string>(3).fill('education-history'),
    ]);
  });

  it('has a list searched for the school’s name, and only for that', () => {
    const list = { kind: 'combobox' as const };
    const steps = plan(
      [
        field('School or University', 'Education 1', list),
        field('Degree', 'Education 1', list),
        field('Company', 'Work Experience 1', list),
      ],
      answers,
    );

    expect(steps.map((step) => (step.by === 'code' ? step.fit : step.by))).toEqual([
      { kind: 'text', text: 'Example Maritime Academy', sure: true, school: true },
      { kind: 'text', text: 'BSc', sure: true },
      { kind: 'text', text: 'Practice Studio', sure: true },
    ]);
  });

  it('never gives a job the person’s own details: a job with no location is theirs to give', () => {
    const steps = plan([field('Location', 'Work Experience 2')], answers);

    // Not Ystad, where they live.
    expect(outcomes(steps)).toEqual(['Work Experience 2 / Location: person (missing)']);
  });

  it('takes a label naming two parts for the more particular: a company’s location is a place', () => {
    const steps = plan(
      [
        field('Company Location', 'Work Experience 1'),
        field('Company Location', 'Work Experience 2'),
        field('Position Location', 'Work Experience 1'),
        field('School Location', 'Education 1'),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / Company Location: code: Trelleborg',
      // Not the company's name.
      'Work Experience 2 / Company Location: person (missing)',
      'Work Experience 1 / Position Location: code: Trelleborg',
      // The profile keeps no school's place, and the school's name isn't one.
      'Education 1 / School Location: person (missing)',
    ]);
  });

  it('gives a past job none of the person’s saved answers: its start and its pay are theirs to say', () => {
    const saving: Answers = {
      ...answers,
      saved: [
        { topic: 'start', choice: 'two-weeks', date: null },
        {
          topic: 'salary',
          choice: 'range',
          range: { currency: 'SEK', min: 40_000, max: 45_000, per: 'month' },
        },
      ],
    };
    const steps = plan(
      [
        field('Start Date', 'Work Experience 2'),
        field('Starting Salary', 'Work Experience 2'),
        // Outside a job's group, the saved answers still go in.
        field('When can you start?', ''),
      ],
      saving,
    );

    expect(outcomes(steps)).toEqual([
      // The job's own start, not the saved one; with no way given to write it, it's theirs.
      'Work Experience 2 / Start Date: person (missing)',
      'Work Experience 2 / Starting Salary: person (never-guessed)',
      ' / When can you start?: code: In two weeks',
    ]);
  });

  it('leaves the person what isn’t here yet, and a group past the profile’s entries', () => {
    const steps = plan(
      [
        field('From', 'Work Experience 1', { hint: 'MM/YYYY' }),
        field('Job Title', 'Work Experience 3'),
        field('Overall Result (GPA)', 'Education 1'),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / From: person (missing)',
      'Work Experience 3 / Job Title: person (missing)',
      'Education 1 / Overall Result (GPA): person (missing)',
    ]);
  });

  it('writes an entry’s dates as the form asks, and a job they’re in has no end', () => {
    const steps = plan(
      [
        field('From', 'Work Experience 1', { limits: { format: 'MM/YYYY' } }),
        field('To', 'Work Experience 1', { limits: { format: 'MM/YYYY' } }),
        field('Start Date', 'Work Experience 2', { limits: { format: 'MM/YYYY' } }),
        field('End Date', 'Work Experience 2', { kind: 'month' }),
        field('From', 'Education 1', { limits: { format: 'YYYY' } }),
        field('To', 'Education 1', { kind: 'date' }),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / From: code: 04/2021',
      // The job they're in: its "To" left empty already says so.
      'Work Experience 1 / To: nobody (answered)',
      'Work Experience 2 / Start Date: code: 01/2017',
      'Work Experience 2 / End Date: code: 2021-01',
      'Education 1 / From: code: 2013',
      'Education 1 / To: code: 2017-01-01',
    ]);
    // A month or a day the profile doesn't have is the first, and fillfree isn't sure of it.
    expect(steps.map((step) => (step.by === 'code' ? step.fit.sure : undefined))).toEqual([
      true,
      undefined,
      false,
      false,
      true,
      false,
    ]);
  });

  it('types no date into a list with no choices yet, unless its placeholder says how', () => {
    const steps = plan(
      [
        field('From', 'Work Experience 1', { kind: 'combobox' }),
        field('To', 'Work Experience 2', { kind: 'combobox', limits: { format: 'MM/YYYY' } }),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / From: person (missing)',
      'Work Experience 2 / To: code: 01/2021',
    ]);
  });

  it('keeps a never-guessed question in a group never-guessed, and an open one for the model', () => {
    const steps = plan(
      [
        field('Reason for leaving', 'Work Experience 2'),
        field('Tell us about a hard day at sea', 'Work Experience 1', { kind: 'longText' }),
        field('What did you enjoy most about this role?', 'Work Experience 1', {
          kind: 'longText',
        }),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 2 / Reason for leaving: person (never-guessed)',
      'Work Experience 1 / Tell us about a hard day at sea: model',
      // It names the role, but it isn't the role's title.
      'Work Experience 1 / What did you enjoy most about this role?: model',
    ]);
  });

  it('leaves a group with no number as it was: a company there is their current one', () => {
    const steps = plan([field('Current company', 'Work Experience')], answers);

    expect(outcomes(steps)).toEqual(['Work Experience / Current company: code: Practice Studio']);
    expect(steps[0]?.topic).toBe('current-company');
  });
});

describe('a group that names a job or a school already', () => {
  const JOB = 'Work Experience 1';
  const NEXT = 'Work Experience 2';
  const SCHOOL = 'Education 1';
  /** What code or the person does with each field that holds nothing, as `outcomes` says it. */
  const toDo = (fields: readonly Field[], held: Answers = answers) =>
    outcomes(plan(fields, held)).filter((line) => !line.endsWith('nobody (filled)'));
  /** A copy of the person with other schools. */
  const schooled = (...education: object[]): Answers => ({
    ...answers,
    profile: Profile.parse({
      ...profile,
      education: education.map((each, index) => ({ id: `e${String(index)}`, ...each })),
    }),
  });

  it('is filled from that one, and the group with none from the next of the rest', () => {
    const fields = [
      field('Job Title', JOB, { value: 'Deckhand' }),
      field('Company', JOB, { value: 'Ystad Ferries AB' }),
      field('Role Description', JOB, { kind: 'longText' }),
      field('Job Title', NEXT),
      field('Company', NEXT),
    ];

    expect(toDo(fields)).toEqual([
      'Work Experience 1 / Role Description: code: Kept the night log\nTrained new crew',
      'Work Experience 2 / Job Title: code: Harbour Pilot',
      'Work Experience 2 / Company: code: Practice Studio',
    ]);
  });

  it('is theirs to fill where the profile doesn’t have it, or only one part of it is the same', () => {
    const rest = [
      field('From', JOB, { limits: { format: 'MM/YYYY' } }),
      field('I currently work here', JOB, { kind: 'checkbox', value: false }),
      field('Company', NEXT),
    ];
    const theirs = [
      'Work Experience 1 / From: person (missing)',
      'Work Experience 1 / I currently work here: person (missing)',
    ];

    expect(toDo([field('Job Title', JOB, { value: 'Lighthouse Keeper' }), ...rest])).toEqual([
      ...theirs,
      // It takes the place of the job of its number all the same.
      'Work Experience 2 / Company: code: Ystad Ferries',
    ]);
    // Another title at a company they were at is another job there, and takes that one's place.
    expect(
      toDo([
        field('Job Title', JOB, { value: 'Senior Deckhand' }),
        field('Company', JOB, { value: 'Ystad Ferries' }),
        ...rest,
      ]),
    ).toEqual([...theirs, 'Work Experience 2 / Company: code: Practice Studio']);
  });

  it('is told by the choice a list shows, and by nothing in a list that hasn’t got one', () => {
    const list = (chosen: string): Partial<Field> => ({
      kind: 'select',
      value: chosen,
      options: ['Select…', 'Fjordside University', 'Example Maritime Academy, Sweden', 'Other'].map(
        (label) => ({ label, value: label.toUpperCase(), chosen: label === chosen }),
      ),
    });
    const degree = field('Degree', SCHOOL);
    const filled = ['Education 1 / Degree: code: BSc'];

    expect(
      toDo([field('School', SCHOOL, list('Example Maritime Academy, Sweden')), degree]),
    ).toEqual(filled);
    expect(toDo([field('School', SCHOOL, list('Fjordside University')), degree])).toEqual([
      'Education 1 / Degree: person (missing)',
    ]);
    // Still to choose from, it names none, and nor does its choice for a school it doesn't have.
    expect(toDo([field('School', SCHOOL, list('Select…')), degree])).toEqual([
      'Education 1 / School: code: Example Maritime Academy, Sweden',
      ...filled,
    ]);
    expect(toDo([field('School', SCHOOL, list('Other')), degree])).toEqual(filled);
  });

  it('is told by a field that asks for the name alone, not by one that only mentions it', () => {
    const about = (group: string, held: Record<string, string>) =>
      Object.entries(held).map(([label, value]) => field(label, group, { value }));
    const filled = [
      'Work Experience 1 / Role Description: code: Brought ferries into a tidal harbour.',
    ];
    const description = field('Role Description', JOB, { kind: 'longText' });

    expect(
      toDo([
        ...about(JOB, {
          'May we contact this employer?': 'Yes',
          'Is this your current position?': 'Yes',
          'Company Phone': '555 0100',
          'Reason for leaving this role': 'Moved',
          'Name of your manager at this company': 'Purser',
          Name: 'Purser',
        }),
        description,
      ]),
    ).toEqual(filled);
    expect(
      toDo([
        ...about(SCHOOL, {
          'Did you graduate from this school?': 'Yes',
          'College Town': 'Kelpwick',
        }),
        field('Degree', SCHOOL),
      ]),
    ).toEqual(['Education 1 / Degree: code: BSc']);
    // Asked in any of these ways, it's the name.
    for (const [label, value] of [
      ['Title', 'Deckhand'],
      ['Position Held', 'Deckhand'],
      ['Job Title / Role', 'Deckhand'],
      ['Employer’s Name', 'Ystad Ferries'],
      ['Name of the Organization', 'Ystad Ferries'],
      ['Company or Employer', 'Ystad Ferries'],
    ]) {
      expect(toDo([...about(JOB, { [label ?? '']: value ?? '' }), description])).toEqual([
        'Work Experience 1 / Role Description: code: Kept the night log\nTrained new crew',
      ]);
    }
  });

  it('is a school only by its own name: one like it is as good as another, and takes its place', () => {
    const near = { institution: 'University of Saltmarsh', degree: 'BSc', field: 'Oceanography' };
    const itself = {
      institution: 'Saltmarsh State University',
      degree: 'MSc',
      field: 'Navigation',
    };
    const fields = [
      field('School', SCHOOL, { value: 'Saltmarsh State University, Sweden' }),
      field('Field of Study', SCHOOL),
      field('School', 'Education 2'),
    ];

    expect(toDo(fields, schooled(near, itself))).toEqual([
      'Education 1 / Field of Study: code: Navigation',
      'Education 2 / School: code: University of Saltmarsh',
    ]);
    expect(
      toDo(
        fields,
        schooled({ institution: 'Fjordside University' }, near, { institution: 'Harbour Academy' }),
      ),
    ).toEqual([
      'Education 1 / Field of Study: person (missing)',
      'Education 2 / School: code: Fjordside University',
    ]);
    const { school } = entriesToAdd(fields.slice(0, 2), Profile.parse(schooled(near).profile));
    expect(school).toEqual([]);
  });

  it('is settled by what the other groups name, whichever comes first', () => {
    const twice: Answers = {
      ...answers,
      profile: Profile.parse({
        ...profile,
        experience: [
          { id: 'x1', title: 'Deckhand', company: 'Kelpline', start: '2019' },
          { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2017' },
          { id: 'x3', title: 'Deckhand', company: 'Nordhamn', start: '2015' },
        ],
      }),
    };
    const job = (number: number, company: string, title = 'Deckhand') => [
      field('Job Title', `Work Experience ${String(number)}`, { value: title }),
      field('Company', `Work Experience ${String(number)}`, { value: company }),
    ];

    // By its number alone the first would be Kelpline’s, which the second says it is.
    expect(toDo([...job(1, ''), ...job(2, 'Kelpline'), ...job(3, 'Nordhamn')], twice)).toEqual([
      'Work Experience 1 / Company: code: Ystad Ferries',
    ]);
    // Nor where the second says no more than the first does, but can be only one of them.
    const thin = [...job(1, ''), ...job(2, 'Kelpline', ''), ...job(3, 'Nordhamn', '')];
    expect(toDo(thin, twice)).toEqual([
      'Work Experience 1 / Company: code: Ystad Ferries',
      'Work Experience 2 / Job Title: code: Deckhand',
      'Work Experience 3 / Job Title: code: Deckhand',
    ]);
    // With two left that could be either, each has its number’s, and the last what’s left.
    expect(toDo([...job(3, ''), ...job(1, ''), ...job(2, 'Nordhamn')], twice)).toEqual([
      'Work Experience 3 / Company: code: Ystad Ferries',
      'Work Experience 1 / Company: code: Kelpline',
    ]);
  });

  it('is asked about where it could be either of two, and its number is another’s', () => {
    const later: Answers = {
      ...answers,
      profile: Profile.parse({
        ...profile,
        experience: [
          ...profile.experience,
          { id: 'x3', title: 'Deckhand', company: 'Kelpline', start: '2015' },
        ],
      }),
    };
    const either = [field('Job Title', JOB, { value: 'Deckhand' }), field('Company', JOB)];

    expect(toDo([...either, field('Company', NEXT)], later)).toEqual([
      'Work Experience 1 / Company: person (missing)',
      'Work Experience 2 / Company: code: Practice Studio',
    ]);
  });

  it('stays the same one once its words are in, where the profile has two alike', () => {
    const years: Answers = {
      ...answers,
      profile: Profile.parse({
        ...profile,
        experience: [
          { id: 'x1', title: 'Deckhand', company: 'Ystad Ferries', start: '2019' },
          { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2015' },
          { id: 'x3', title: 'Purser', company: 'Kelpline', start: '2012' },
        ],
      }),
    };
    /** When each of three jobs began, by a plan of the first, theirs, and of two with nothing in. */
    const starts = (title: string, company: string) => {
      const form = [1, 2, 3].flatMap((number) => {
        const [name, theirs] = [`Work Experience ${String(number)}`, number === 1];
        return [
          field('Job Title', name, { value: theirs ? title : '' }),
          field('Company', name, { value: theirs ? company : '' }),
          field('From', name, { limits: { format: 'YYYY' } }),
        ];
      });
      const began = (steps: readonly Step[]) =>
        outcomes(steps).filter((line) => line.includes('From'));
      const first = plan(form, years);
      // As the form stands once the titles and companies are filled, and nothing else is.
      const filled = first.map((step) =>
        step.by === 'code' && step.field.label !== 'From'
          ? { ...step.field, value: fitWords(step.fit) }
          : step.field,
      );
      expect(began(plan(filled, years))).toEqual(began(first));
      return began(first);
    };

    // The person's own first one is the last of the profile's, or like it, or none of them.
    const inOrder = [
      'Work Experience 2 / From: code: 2019',
      'Work Experience 3 / From: code: 2015',
    ];
    expect(starts('Purser', 'Kelpline')).toEqual([
      'Work Experience 1 / From: code: 2012',
      ...inOrder,
    ]);
    expect(starts('Cook', 'Kelpline')).toEqual([
      'Work Experience 1 / From: person (missing)',
      ...inOrder,
    ]);
    expect(starts('Cook', 'Nordhamn')).toEqual([
      'Work Experience 1 / From: person (missing)',
      'Work Experience 2 / From: code: 2015',
      'Work Experience 3 / From: code: 2012',
    ]);
  });

  it('is the one it says the most about, before a group that says less of the same one', () => {
    const fields = [
      field('Job Title', JOB, { value: 'Deckhand' }),
      field('Company', JOB),
      field('Job Title', NEXT, { value: 'Deckhand' }),
      field('Company', NEXT, { value: 'Ystad Ferries' }),
      field('Role Description', NEXT, { kind: 'longText' }),
    ];

    expect(toDo(fields)).toEqual([
      'Work Experience 1 / Company: person (missing)',
      'Work Experience 2 / Role Description: code: Kept the night log\nTrained new crew',
    ]);
  });

  it('tells two degrees at one school apart by their level, and two alike by the group’s number', () => {
    const both = schooled(
      { institution: 'Saltmarsh University', degree: 'BSc', field: 'Oceanography' },
      { institution: 'Saltmarsh University', degree: 'MSc', field: 'Navigation' },
    );
    const at = (group: string, degree: string) => [
      field('School', group, { value: 'Saltmarsh University' }),
      field('Degree', group, { value: degree }),
      field('Field of Study', group),
    ];

    expect(toDo(at(SCHOOL, 'Master’s degree'), both)).toEqual([
      'Education 1 / Field of Study: code: Navigation',
    ]);
    expect(toDo(at('Education 2', ''), both)).toEqual([
      'Education 2 / Degree: code: MSc',
      'Education 2 / Field of Study: code: Navigation',
    ]);
    // A third group at the same school is one of the two, and which can't be told.
    expect(toDo(at('Education 3', ''), both)).toEqual([
      'Education 3 / Degree: person (missing)',
      'Education 3 / Field of Study: person (missing)',
    ]);
    expect(toDo(at(SCHOOL, 'PhD'), both)).toEqual([
      'Education 1 / Field of Study: person (missing)',
    ]);
  });

  it('goes by what the profile says alone: what it leaves out tells nothing', () => {
    const thin: Answers = {
      ...answers,
      profile: Profile.parse({
        ...profile,
        experience: [
          { id: 'x1', title: 'Deckhand', company: '', start: '2019' },
          { id: 'x2', title: 'Deckhand', company: 'Ystad Ferries', start: '2017' },
          { id: 'x3', title: '', company: 'Kelpline', start: '2015' },
        ],
        education: [
          { id: 's1', institution: '', degree: 'Seafarer’s Certificate', start: '2014' },
          { id: 's2', institution: 'Harbour Academy', degree: 'Officer Training', start: '2011' },
        ],
      }),
    };
    const dated = (...held: Field[]) => {
      const [{ group } = { group: '' }] = held;
      return toDo([...held, field('From', group, { limits: { format: 'YYYY' } })], thin);
    };
    const title = (value: string) => field('Job Title', JOB, { value });
    const company = (value: string) => field('Company', JOB, { value });

    // The one that says both, before the one that says only the title.
    expect(dated(title('Deckhand'), company('Ystad Ferries'))).toEqual([
      'Work Experience 1 / From: code: 2017',
    ]);
    expect(dated(title('Deckhand'), company('Pike and Harrow'))).toEqual([
      'Work Experience 1 / From: code: 2019',
    ]);
    expect(dated(title('Purser'), company('Kelpline'))).toEqual([
      'Work Experience 1 / From: code: 2015',
    ]);
    // A title none of them says isn't the one that leaves its title out.
    expect(dated(title('Lighthouse Keeper'))).toEqual([
      'Work Experience 1 / From: person (missing)',
    ]);
    // The one school they have, kept without its name, is the one a group names.
    expect(
      toDo(
        [field('School', SCHOOL, { value: 'Kestrel Bay College' }), field('Degree', SCHOOL)],
        schooled({ institution: '', degree: 'MSc' }),
      ),
    ).toEqual(['Education 1 / Degree: code: MSc']);
    const school = field('School', SCHOOL, { value: 'Harbour Academy' });
    // Nor does a degree of no level that's known, or a state that reads as one.
    expect(dated(school, field('Degree', SCHOOL, { value: 'BSc' }))).toEqual([
      'Education 1 / From: code: 2011',
    ]);
    expect(
      toDo([
        field('School', SCHOOL, { value: 'Example Maritime Academy' }),
        field('State', SCHOOL, { value: 'MA' }),
        field('Degree', SCHOOL),
      ]),
    ).toEqual(['Education 1 / Degree: code: BSc']);
  });

  it('leaves for an “Add” the entries no group is, and as many as it did for a group it can’t place', () => {
    const toAdd = (...held: string[]) => {
      const { job } = entriesToAdd(
        held.map((value, index) =>
          field('Job Title', `Work Experience ${String(index + 1)}`, { value }),
        ),
        profile,
      );
      return job.map(({ title }) => title);
    };

    expect(toAdd()).toEqual(['Harbour Pilot', 'Deckhand']);
    expect(toAdd('')).toEqual(['Deckhand']);
    expect(toAdd('Deckhand')).toEqual(['Harbour Pilot']);
    expect(toAdd('Lighthouse Keeper')).toEqual(['Deckhand']);
    expect(toAdd('Deckhand', 'Lighthouse Keeper')).toEqual([]);
    // One a school's group takes the place of is a school, whatever its number.
    const schools = [field('School', 'Education 2'), field('Job Title', JOB)];
    expect(entriesToAdd(schools, profile).job.map(({ title }) => title)).toEqual(['Deckhand']);
  });

  it('leaves none for an “Add” that a group could be, though which it is can’t be told', () => {
    const twice = (...titles: string[]) =>
      Profile.parse({
        ...profile,
        experience: titles.map((title, at) => ({
          id: `x${String(at)}`,
          title,
          company: ['Kelpline', 'Nordhamn', 'Practice Studio'][at],
          start: String(2020 - at),
        })),
      });
    const toAdd = (theirs: Profile, ...held: string[]) => {
      const groups = held.map((value, index) =>
        field('Job Title', `Work Experience ${String(index + 1)}`, { value }),
      );
      return entriesToAdd(groups, theirs).job.map(({ company }) => company);
    };

    // The group is one of the two cooks, so one is left to add, and the pilot.
    const last = twice('Harbour Pilot', 'Cook', 'Cook');
    expect(toAdd(last, 'Cook')).toEqual(['Kelpline', 'Practice Studio']);
    expect(toAdd(last, 'Cook', 'Cook')).toEqual(['Kelpline']);
    // Both are other groups' by their numbers, and this one still has a place.
    expect(toAdd(twice('Cook', 'Cook', 'Harbour Pilot'), '', '', 'Cook')).toEqual([]);
  });

  it('gives one it can’t place its number’s entry, so the group before it still has its own', () => {
    expect(
      toDo([field('Job Title', JOB), field('Job Title', NEXT, { value: 'Lighthouse Keeper' })]),
    ).toEqual(['Work Experience 1 / Job Title: code: Harbour Pilot']);
  });

  it('gives one it can’t place its number’s entry of those it’s like, so the one before has its own', () => {
    const there: Answers = {
      ...answers,
      profile: Profile.parse({
        ...profile,
        experience: ['Harbour Pilot', 'Deckhand', 'Purser'].map((title, index) => ({
          id: `x${String(index)}`,
          title,
          company: index === 2 ? 'Kelpline' : 'Ystad Ferries',
          start: '2017',
        })),
      }),
    };
    const other = (group: string) => [
      field('Job Title', group, { value: 'Senior Deckhand' }),
      field('Company', group, { value: 'Ystad Ferries' }),
    ];

    expect(toDo([field('Job Title', JOB), ...other(NEXT)], there)).toEqual([
      'Work Experience 1 / Job Title: code: Harbour Pilot',
    ]);
    // Its number’s is at another company: it’s one of the two at this one.
    const last = other('Work Experience 3');
    expect(toDo([field('Job Title', JOB), field('Job Title', NEXT), ...last], there)).toEqual([
      'Work Experience 1 / Job Title: code: Deckhand',
      'Work Experience 2 / Job Title: code: Purser',
    ]);
  });

  it('adds the next school past a numbered one, which asks for a school in the same words', () => {
    const two = schooled(
      { institution: 'Saltmarsh University' },
      { institution: 'Fjordside University' },
    );
    const { school } = entriesToAdd([field('School', SCHOOL)], Profile.parse(two.profile));
    expect(school.map(({ institution }) => institution)).toEqual(['Fjordside University']);
  });

  describe('on a form that takes them one at a time, and shows those that are in as words', () => {
    const line = (parts: Record<string, string>) =>
      Object.entries(parts).map(([label, value]) => ({ label, value }));
    const pilot = line({ title: 'Harbour Pilot', company: 'Practice Studio', period: 'Present' });
    const deckhand = line({ title: 'Deckhand', company: 'Ystad Ferries', summary: 'Night log' });
    const keeper = line({ title: 'Lighthouse Keeper' });
    /** The one that's open, after those that are in. */
    const open = (...lines: { label: string; value: string }[][]) => {
      const group = `Experience ${String(lines.length + 1)}`;
      return [field('Title', group, { lines }), field('Company', group, { lines })];
    };

    it('fills the one that’s open with the last that isn’t in yet, as each goes on top', () => {
      expect(toDo(open())).toEqual([
        'Experience 1 / Title: code: Deckhand',
        'Experience 1 / Company: code: Ystad Ferries',
      ]);
      expect(toDo(open(pilot))).toEqual([
        'Experience 2 / Title: code: Deckhand',
        'Experience 2 / Company: code: Ystad Ferries',
      ]);
      // Whichever is in, and whatever its place.
      expect(toDo(open(deckhand))).toEqual([
        'Experience 2 / Title: code: Harbour Pilot',
        'Experience 2 / Company: code: Practice Studio',
      ]);
      expect(toDo(open(deckhand, pilot))).toEqual([
        'Experience 3 / Title: person (missing)',
        'Experience 3 / Company: person (missing)',
      ]);
    });

    it('knows a school by its line, and two degrees there by theirs', () => {
      const both = schooled(
        { institution: 'Saltmarsh University', degree: 'BSc', field: 'Oceanography' },
        { institution: 'Saltmarsh University', degree: 'MSc', field: 'Navigation' },
      );
      const bachelor = line({
        school: 'Saltmarsh University',
        field_of_study: 'Oceanography',
        degree: 'BSc',
      });
      const master = line({ school: 'Saltmarsh University', degree: 'MSc' });
      const next = (...lines: { label: string; value: string }[][]) =>
        toDo([field('Degree', `Education ${String(lines.length + 1)}`, { lines })], both);

      expect(next(bachelor)).toEqual(['Education 2 / Degree: code: MSc']);
      expect(next(master)).toEqual(['Education 2 / Degree: code: BSc']);
    });

    it('leaves for its “Add” those that aren’t in, by what the button says is', () => {
      const left = (...lines: { label: string; value: string }[][]) => {
        const adds = [{ section: 'Education' }, { section: 'Experience', lines }];
        return entriesToAdd([], profile, adds).job.map(({ title }) => title);
      };

      expect(left()).toEqual(['Harbour Pilot', 'Deckhand']);
      expect(left(deckhand)).toEqual(['Harbour Pilot']);
      expect(left(deckhand, pilot)).toEqual([]);
      // One the profile doesn't have takes the place of one, as a group does.
      expect(left(keeper)).toEqual(['Deckhand']);
      expect(entriesToAdd([], profile, [{ section: 'Experience', lines: [pilot] }]).school).toEqual(
        profile.education,
      );
      // With one open, its own fields say what's in, and what the button said before is old.
      const purser = { id: 'x3', title: 'Purser', company: 'Kelpline', start: '2015' };
      const three = Profile.parse({ ...profile, experience: [...profile.experience, purser] });
      const adds = [{ section: 'Experience', lines: [] }];
      const { job } = entriesToAdd(open(line({ title: 'Purser' })), three, adds);
      expect(job.map(({ title }) => title)).toEqual(['Harbour Pilot']);
    });
  });

  it('says a run adds the next one alone where a form takes them one at a time, and none while one is open', () => {
    const adding = (fields: Field[], lines?: Field['lines']) => {
      const adds = [
        { section: 'Experience', ...(lines === undefined ? {} : { lines }) },
        { section: 'Education', ...(lines === undefined ? {} : { lines: [] }) },
      ];
      const { job, school } = entriesAdded(fields, profile, adds);
      return [...job.map(({ title }) => title), ...school.map(({ institution }) => institution)];
    };

    expect(adding([])).toEqual(['Harbour Pilot', 'Deckhand', 'Example Maritime Academy']);
    expect(adding([], [])).toEqual(['Harbour Pilot', 'Example Maritime Academy']);
    const pilot = [{ label: 'title', value: 'Harbour Pilot' }];
    expect(adding([], [pilot])).toEqual(['Deckhand', 'Example Maritime Academy']);
    expect(adding([field('Title', 'Experience 1', { lines: [] })], [])).toEqual([
      'Example Maritime Academy',
    ]);
  });

  it('takes a number that isn’t a place in a list for what it is, at once', () => {
    const began = performance.now();
    expect(toDo([field('Company', 'Job 948213377')])).toEqual([
      'Job 948213377 / Company: person (missing)',
    ]);
    expect(performance.now() - began).toBeLessThan(1000);
  });

  it('is known by the form as it stands, for a field planned by itself or as if it were empty', () => {
    const title = field('Job Title', JOB, { value: 'Deckhand' });
    const company = field('Company', JOB);
    const form = [title, company];

    expect(outcomes(plan([company], answers, form))).toEqual([
      'Work Experience 1 / Company: code: Ystad Ferries',
    ]);
    expect(outcomes(plan([{ ...title, value: '' }, company], answers, form))).toEqual([
      'Work Experience 1 / Job Title: code: Deckhand',
      'Work Experience 1 / Company: code: Ystad Ferries',
    ]);
  });
});

describe('a job’s “I currently work here”', () => {
  const box = (label: string, group: string, kind: Field['kind'] = 'checkbox') =>
    field(label, group, { kind });

  it('is ticked for the job the profile has no end for, and left unticked for one that ended', () => {
    const steps = plan(
      [
        box('I currently work here', 'Work Experience 1'),
        box('I currently work here', 'Work Experience 2'),
        box('I currently work here', 'Work Experience 3'),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / I currently work here: code: Ticked',
      // Unticked already says the job has ended.
      'Work Experience 2 / I currently work here: nobody (answered)',
      // The profile has no third job.
      'Work Experience 3 / I currently work here: person (missing)',
    ]);
  });

  it('is read in other words, as a switch too, and no other box in the group is ticked', () => {
    const steps = plan(
      [
        box('This is my current job', 'Work Experience 1'),
        box('I still work here', 'Work Experience 1', 'switch'),
        box('I’m currently working here*', 'Work Experience 1'),
        box('Current', 'Work Experience 1'),
        box('Part-time', 'Work Experience 1'),
      ],
      answers,
    );

    expect(outcomes(steps)).toEqual([
      'Work Experience 1 / This is my current job: code: Ticked',
      'Work Experience 1 / I still work here: code: Ticked',
      'Work Experience 1 / I’m currently working here*: code: Ticked',
      'Work Experience 1 / Current: code: Ticked',
      'Work Experience 1 / Part-time: person (missing)',
    ]);
  });

  it('never ticks a box that only names the current job, as a consent does', () => {
    const steps = plan(
      [
        box('May we contact your current employer?', 'Work Experience 1'),
        box('Do not contact my current employer', 'Work Experience 1'),
        box('I do not currently work here', 'Work Experience 1'),
      ],
      answers,
    );

    expect(steps.every((step) => step.by !== 'code')).toBe(true);
  });
});
