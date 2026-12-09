import { describe, expect, it } from 'vitest';
import { answersLine, firstNameOf } from './YouAreSet';

describe("you're set's words", () => {
  it('takes the first name as it was written, or nothing', () => {
    expect(firstNameOf('Ada Okafor')).toBe('Ada');
    expect(firstNameOf('  Mary Ann  Smith ')).toBe('Mary');
    expect(firstNameOf('ADA OKAFOR')).toBe('ADA');
    expect(firstNameOf('')).toBe('');
  });

  it('says how many answers are saved, one by itself, and nothing for none', () => {
    expect(answersLine(38)).toBe('38 answers saved. you won’t type these again.');
    expect(answersLine(1)).toBe('1 answer saved. you won’t type it again.');
    expect(answersLine(0)).toBe('');
  });
});
