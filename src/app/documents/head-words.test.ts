import { describe, expect, it } from 'vitest';
import { pageWords, resumeSentence } from './head-words';

/* What the Documents head says: how many pages the resume runs to, and how it's set. */

describe('the Documents head’s line', () => {
  it('says how many pages, one or more', () => {
    expect(pageWords(1)).toBe('1 page');
    expect(pageWords(2)).toBe('2 pages');
    expect(pageWords(1200, 'en-GB')).toBe('1,200 pages');
  });
});

describe('the Documents head’s sentence', () => {
  it('says the template and paper, and names the profile where there’s more than one', () => {
    expect(resumeSentence('Plain', 'Letter')).toBe(
      'Your profile as a resume, in Plain on Letter paper. Change your profile and it changes here too.',
    );
    expect(resumeSentence('Banner', 'A4', 'Deck officer')).toMatch(
      /^Your Deck officer profile as a resume, in Banner on A4 paper\./u,
    );
  });

  it('says "profile" once where the name says it already', () => {
    expect(resumeSentence('Plain', 'A4', 'Second profile')).toMatch(
      /^Your Second profile as a resume,/u,
    );
  });
});
