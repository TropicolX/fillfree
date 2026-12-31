import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { keptWords } from './kept-words';

const field = (label: string, group = '', hint = ''): Field => ({
  ...{ id: `${group}: ${label}`, kind: 'text', label, group, hint, value: '', options: [] },
  ...{ required: false, locked: false, limits: {} },
});
/** What each field's answer is kept under, on a form of them. */
const kept = (...form: Field[]) => form.map((each) => keptWords(each, form));

describe('the words an answer is kept under', () => {
  it('are none for a pay or a start that’s a past job’s only by what stands around it', () => {
    expect(kept(field('Salary', 'Work experience'))).toEqual([undefined]);
    expect(kept(field('Salary', '', 'What you earn now'))).toEqual([undefined]);
    expect(kept(field('Start date', 'Education'))).toEqual([undefined]);
    // Its own words aren't on pay at all, and another form's can be on what they'd like.
    expect(kept(field('How much?', 'Current salary'))).toEqual([undefined]);
    expect(kept(field('How much?', 'Desired salary'))).toEqual(['How much?']);
    expect(kept(field('Start date'), field('End date'))).toEqual([undefined, 'End date']);
  });

  it('are the question’s own where it says so itself, or asks what they’d like', () => {
    expect(kept(field('Current salary', 'Work experience'))).toEqual(['Current salary']);
    expect(kept(field('', 'Current salary'))).toEqual(['Current salary']);
    expect(kept(field('Current job start date'))).toEqual(['Current job start date']);
    expect(kept(field('Salary'), field('Start date'))).toEqual(['Salary', 'Start date']);
    expect(kept(field('Name', 'Work experience'))).toEqual(['Name']);
  });

  it('are the lone question’s where a past job’s is asked alike beside it', () => {
    expect(kept(field('Salary', 'Work experience'), field('Salary'))).toEqual([
      undefined,
      'Salary',
    ]);
    expect(kept(field('Name'), field('Name', 'A friend'))).toEqual([undefined, undefined]);
  });

  it('are none in a numbered job, which takes no other question’s place', () => {
    expect(kept(field('Location', 'Work experience 1'), field('Location'))).toEqual([
      undefined,
      'Location',
    ]);
  });
});
