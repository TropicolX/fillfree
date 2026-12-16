import { describe, expect, it } from 'vitest';
import {
  FORMS_GET,
  KEEP_ONE_EACH,
  NOTHING_FILLED,
  profileLine,
  profileSentence,
  TO_CHECK,
} from './head-words';

/*
 * What the Profiles head says: how many lines are left to check or how much is filled in, and
 * what the page is for.
 */

/** The line as it reads, the highlighter's words in brackets. */
const read = ({ before, lit, after }: ReturnType<typeof profileLine>) =>
  `${before}[${lit}]${after}`;

describe('the Profiles head’s line', () => {
  it('says how many are left to check, while any are', () => {
    expect(read(profileLine(2, 4))).toBe('[2] to check.');
    expect(read(profileLine(1, 0))).toBe('[1] to check.');
    expect(read(profileLine(1200, 4, 'en-GB'))).toBe('[1,200] to check.');
  });

  it('with none to check, says how much of the profile is filled in', () => {
    expect(read(profileLine(0, 10))).toBe('[10 of 13] filled in.');
    expect(read(profileLine(0, 13))).toBe('[13 of 13] filled in.');
    expect(read(profileLine(0, 1))).toBe('[1 of 13] filled in.');
  });

  it('with nothing filled in, says so with yet on the highlighter', () => {
    expect(read(profileLine(0, 0))).toBe('nothing filled in [yet.]');
  });
});

describe('the Profiles head’s sentence', () => {
  it('points at the highlighter while lines are left to check, however many profiles', () => {
    expect(profileSentence(1, 1, 5)).toBe(TO_CHECK);
    expect(profileSentence(2, 3, 5)).toBe(TO_CHECK);
  });

  it('says why to keep another with one profile, and what a change does with more', () => {
    expect(profileSentence(0, 1, 5)).toBe(KEEP_ONE_EACH);
    expect(profileSentence(0, 2, 5)).toBe(FORMS_GET);
  });

  it('asks for details where nothing is filled in, however many profiles', () => {
    expect(profileSentence(0, 1, 0)).toBe(NOTHING_FILLED);
    expect(profileSentence(0, 2, 0)).toBe(NOTHING_FILLED);
  });
});
