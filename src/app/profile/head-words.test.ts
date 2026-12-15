import { describe, expect, it } from 'vitest';
import { checkWords, FORMS_GET, KEEP_ONE_EACH, profileSentence, TO_CHECK } from './head-words';

/* What the Profiles head says: how many lines are left to check, and what the page is for. */

describe('the Profiles head’s line', () => {
  it('says how many are left to check, or none', () => {
    expect(checkWords(0)).toBe('none');
    expect(checkWords(1)).toBe('1');
    expect(checkWords(1200, 'en-GB')).toBe('1,200');
  });
});

describe('the Profiles head’s sentence', () => {
  it('points at the highlighter while lines are left to check, however many profiles', () => {
    expect(profileSentence(1, 1)).toBe(TO_CHECK);
    expect(profileSentence(2, 3)).toBe(TO_CHECK);
  });

  it('says why to keep another with one profile, and what a change does with more', () => {
    expect(profileSentence(0, 1)).toBe(KEEP_ONE_EACH);
    expect(profileSentence(0, 2)).toBe(FORMS_GET);
  });
});
