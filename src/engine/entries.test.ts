import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { Profile } from '../profiles/profile';
import { entryOf } from './entries';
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

describe('which entry a group is', () => {
  it('reads a job or a school by its group’s words and number, counted from 0', () => {
    expect(entryOf(field('Company', 'Work Experience 1'))).toEqual({ kind: 'job', index: 0 });
    expect(entryOf(field('Company', 'Employment History 3'))).toEqual({ kind: 'job', index: 2 });
    expect(entryOf(field('Company', 'Experience #2'))).toEqual({ kind: 'job', index: 1 });
    expect(entryOf(field('School', 'Education 2'))).toEqual({ kind: 'school', index: 1 });
  });

  it('is none for a group with no number, another group, or none', () => {
    expect(entryOf(field('Company', 'Work Experience'))).toBeUndefined();
    expect(entryOf(field('Company', 'References 1'))).toBeUndefined();
    expect(entryOf(field('Company', ''))).toBeUndefined();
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
