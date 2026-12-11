import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { fitWords } from './fit';
import { workedHere } from './worked-here';

/* A made-up person, whose resume names two made-up companies, applying to a third. */

const options = (...labels: string[]): FieldOption[] =>
  labels.map((label) => ({ label, value: label, chosen: false }));

const asked = (label: string, choices = options('Yes', 'No')): Field => ({
  id: 'e1',
  kind: 'select',
  label,
  group: '',
  hint: '',
  value: '',
  options: choices,
  required: true,
  locked: false,
  limits: {},
});

const harbour = { name: 'Harbour Ferries', names: ['Harbour Ferries', 'harbourferries'] };
const resume = ['Northwind Freight', 'Brightwater Haulage Ltd'];

/**
 * The answer's words and whether it's sure, or why there's none, for a person whose resume names
 * these companies and who is in none of their jobs now.
 */
const answered = (field: Field, ever: readonly string[] = resume, at = harbour) => {
  const answer = workedHere(field, at, { ever, now: [] });
  if ('fit' in answer) return { said: fitWords(answer.fit), sure: answer.fit.sure };
  return answer;
};

describe('whether they have worked at the company', () => {
  it('says no where no job on their resume is at it, and yes where one is', () => {
    const before = asked('Have you ever worked for Harbour Ferries before, as an employee?');
    expect(answered(before)).toEqual({ said: 'No', sure: true });
    expect(answered(before, [...resume, 'Harbour Ferries Ltd'])).toEqual({
      said: 'Yes',
      sure: true,
    });
    // Its board's name for it, as the resume may write it.
    expect(answered(before, ['harbourferries'])).toEqual({ said: 'Yes', sure: true });
    // Asked by the resume's own name for it, as a company's legal form follows it.
    const brightwater = { name: 'Brightwater Haulage', names: ['Brightwater Haulage'] };
    expect(
      answered(
        asked('Are you currently, or have you previously, worked at Brightwater Haulage?'),
        resume,
        brightwater,
      ),
    ).toEqual({ said: 'Yes', sure: true });
  });

  it('says yes unsure where a company on their resume only shares part of its name', () => {
    const before = asked('Have you ever worked for Harbour Ferries before, as an employee?');
    // A name that holds this one's may be a part of it, or another company.
    expect(answered(before, ['Harbour Ferries Freight'])).toEqual({ said: 'Yes', sure: false });
    // As may one held in it, whichever name it goes by.
    expect(answered(before, ['Harbour'])).toEqual({ said: 'Yes', sure: false });
    const freight = { name: 'Harbour Ferries Freight', names: ['Harbour Ferries Freight'] };
    expect(
      answered(
        asked('Have you ever worked for Harbour Ferries Freight?'),
        ['Harbour Ferries'],
        freight,
      ),
    ).toEqual({ said: 'Yes', sure: false });
  });

  it('answers "us" as the company asking', () => {
    expect(answered(asked('Have you worked for us before?'))).toEqual({ said: 'No', sure: true });
  });

  it('leaves a question about another company as no question of this kind', () => {
    const agency = asked(
      'Have you ever worked for a government agency, as a contractor or employee?',
    );
    expect(answered(agency)).toEqual({ notHere: true });
    // With no company known for the application, none is this one.
    expect(
      workedHere(asked('Have you ever worked for Harbour Ferries?'), undefined, { ever: resume }),
    ).toEqual({
      notHere: true,
    });
  });

  it('says a no that takes in its subsidiaries, or companies it bought, unsure', () => {
    const wider = asked(
      'Have you been employed by Harbour Ferries, or any subsidiary or affiliate of it, in the past?',
    );
    expect(answered(wider)).toEqual({ said: 'No', sure: false });
    expect(answered(wider, ['Harbour Ferries'])).toEqual({ said: 'Yes', sure: true });
  });

  it('answers a question about now alone by the jobs they’re in', () => {
    const now = asked('Do you currently work for Harbour Ferries?');
    const left = { ever: [...resume, 'Harbour Ferries'], now: [] };
    expect(workedHere(now, harbour, left)).toMatchObject({ fit: { option: { label: 'No' } } });
    const there = { ever: [...resume, 'Harbour Ferries'], now: ['Harbour Ferries Ltd'] };
    expect(workedHere(now, harbour, there)).toMatchObject({ fit: { option: { label: 'Yes' } } });
    // With no resume in use, the jobs they're in aren't known.
    expect(workedHere(now, harbour, { ever: resume })).toEqual({ left: 'missing' });
    // Now or before is every job.
    const either = asked('Are you currently, or have you ever, worked for Harbour Ferries?');
    expect(workedHere(either, harbour, left)).toMatchObject({ fit: { option: { label: 'Yes' } } });
  });

  it('leaves it to them with no resume, or where the choices don’t say a yes or a no once', () => {
    const before = asked('Have you previously worked for Harbour Ferries?');
    expect(workedHere(before, harbour, undefined)).toEqual({ left: 'missing' });
    expect(answered(before, [])).toEqual({ left: 'missing' });
    const twoYeses = asked(
      'Have you previously worked for Harbour Ferries?',
      options('Yes, as an employee', 'Yes, as a contractor', 'No, never'),
    );
    expect(answered(twoYeses, ['Harbour Ferries'])).toEqual({ left: 'no-fit' });
    expect(answered(twoYeses)).toEqual({ said: 'No, never', sure: true });
  });
});
