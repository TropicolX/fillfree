import { describe, expect, it } from 'vitest';
import { plan, type Answers } from '../../engine/plan';
import type { FieldOption } from '../../page/snapshot/fields';
import { field, PERSON } from './application-world';
import { proposedOf } from './proposed';

/* What a run will put into a form, shown before the person says "Fill it". */

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const SPONSORSHIP = 'Will you need visa sponsorship to work in Sweden?';
const RESUME = { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERi0=' };

/** Someone who can work in Sweden with no sponsorship, and said they'd move for a job. */
const SAVED: Answers = {
  ...PERSON,
  saved: [
    { topic: 'work', country: 'SE', choice: 'yes' },
    { topic: 'moving', choice: 'yes' },
  ],
  workIn: ['SE'],
  resume: RESUME,
};

/** A row code fills from the profile, sure of it. */
const profile = (id: string, asked: string, value: string) =>
  ({ id, asked, value, from: 'profile', sure: true }) as const;

describe('what a run will put in', () => {
  it('lists each field code fills, in the form’s order, by the form’s question and the value', () => {
    const fields = [
      field('e1', 'First name'),
      field('e2', 'What draws you to working on the water?', { kind: 'longText' }),
      field('e3', 'Email', { kind: 'email' }),
      field('e4', SPONSORSHIP, { kind: 'select', options: [choice('Yes'), choice('No')] }),
    ];

    expect(proposedOf(plan(fields, SAVED), SAVED)).toEqual([
      { ...profile('e1', 'First name', 'Linnea'), topic: 'first-name' },
      { ...profile('e3', 'Email', 'linnea.h@example.com'), topic: 'email' },
      // A saved answer, as the choice of the form's own that says it.
      {
        id: 'e4',
        asked: SPONSORSHIP,
        value: 'No',
        from: 'saved',
        sure: true,
        topic: 'visa-sponsorship',
      },
    ]);
  });

  it('lists an answer kept from an earlier form as theirs, with the company its words named', () => {
    const WATER = 'What draws you to working on the water?';
    const answers: Answers = {
      ...PERSON,
      kept: [
        { question: SPONSORSHIP, words: 'No' },
        { question: WATER, words: 'Harbour Ferries runs my crossing.', company: 'Harbour Ferries' },
      ],
      company: { name: 'Coastal Crossings', names: ['Coastal Crossings'] },
    };
    const fields = [
      field('e1', SPONSORSHIP, { kind: 'select', options: [choice('Yes'), choice('No')] }),
      field('e2', WATER, { kind: 'longText' }),
    ];

    expect(proposedOf(plan(fields, answers), answers)).toEqual([
      { id: 'e1', asked: SPONSORSHIP, value: 'No', from: 'kept', sure: true },
      {
        id: 'e2',
        asked: WATER,
        value: 'Coastal Crossings runs my crossing.',
        from: 'kept',
        company: 'Harbour Ferries',
        sure: true,
      },
    ]);
  });

  it('marks what fillfree isn’t sure of: a value bent to fit its field', () => {
    // As a year and a month are, written into a date field as its first day: the plan says so.
    const answers: Answers = PERSON;
    const steps = plan([field('e1', 'First name')], answers).map((step) =>
      step.by === 'code' && step.fit.kind === 'text'
        ? { ...step, fit: { ...step.fit, sure: false } }
        : step,
    );

    expect(proposedOf(steps, answers)).toEqual([
      { ...profile('e1', 'First name', 'Linnea'), sure: false, topic: 'first-name' },
    ]);
  });

  it('lists the resume once, by its file’s name, where the form takes it and fillfree kept it', () => {
    const fields = [
      field('e1', 'Resume', { kind: 'file', value: [], limits: { accept: '.pdf' } }),
      field('e2', 'Resume (again)', { kind: 'file', value: [], limits: { accept: '.pdf' } }),
    ];

    expect(proposedOf(plan(fields, SAVED), SAVED)).toEqual([
      { id: 'e1', asked: 'Resume', value: 'linnea-haverkamp.pdf', from: 'file', sure: true },
    ]);
    // With no file kept, or an input that won't take it, there's nothing to attach.
    expect(proposedOf(plan(fields, PERSON), PERSON)).toEqual([]);
    const words = [field('e1', 'Resume', { kind: 'file', value: [], limits: { accept: '.docx' } })];
    expect(proposedOf(plan(words, SAVED), SAVED)).toEqual([]);
  });

  it('lists a list a run opens to find a saved answer, by that answer in words', () => {
    // A custom list whose choices are on the page only once it's opened.
    const fields = [
      field('e1', SPONSORSHIP, { kind: 'combobox' }),
      field('e2', 'Are you open to relocating?', { kind: 'combobox' }),
    ];

    expect(proposedOf(plan(fields, SAVED), SAVED)).toEqual([
      { id: 'e1', asked: SPONSORSHIP, value: 'No', from: 'saved', sure: true },
      { id: 'e2', asked: 'Are you open to relocating?', value: 'Yes', from: 'saved', sure: true },
    ]);
  });

  it('lists no list whose choices couldn’t say the saved answer: a salary, a day they picked', () => {
    const answers: Answers = {
      ...SAVED,
      saved: [
        { topic: 'salary', choice: 'per-job', range: null },
        { topic: 'start', choice: 'date', date: '2027-03-03' },
      ],
    };
    const fields = [
      field('e1', 'Expected salary', { kind: 'combobox' }),
      field('e2', 'Earliest start date', { kind: 'combobox' }),
    ];

    expect(proposedOf(plan(fields, answers), answers)).toEqual([]);
  });

  it('lists nothing that’s the person’s, held already, or locked', () => {
    const fields = [
      field('e1', 'Why do you want to work here?', { kind: 'longText' }),
      field('e2', 'First name', { value: 'Lin' }),
      field('e3', 'Email', { kind: 'email', locked: true }),
      field('e4', 'Gender', { kind: 'select', options: [choice('Woman'), choice('Man')] }),
    ];

    expect(proposedOf(plan(fields, SAVED), SAVED)).toEqual([]);
  });
});
