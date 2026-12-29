import { describe, expect, it } from 'vitest';
import {
  asksWhere,
  companyTyped,
  roleAt,
  foundWords,
  type LookingFor,
  lookWords,
  whereWords,
} from './look-for-words';
import { noneFound } from './none-words';

describe('a role at a company by the name it’s kept by', () => {
  it('has the name in place of what was typed, after the last “at”', () => {
    expect(roleAt('kelpline', 'KLP')).toBe('at KLP');
    expect(roleAt('at Kelpline', 'KLP')).toBe('at KLP');
    expect(roleAt('night cook at sea At Kelpline Ports', 'KLP')).toBe('night cook at sea at KLP');
    expect(roleAt('Seat Kelpline', 'KLP')).toBe('at KLP');
  });
});

describe('the company a role’s words may name', () => {
  it('is all of them where nothing has them, or what’s after the last “at”', () => {
    expect(companyTyped('Kelpline', 0)).toBe('Kelpline');
    expect(companyTyped('  Harbour   Pilot & Söner  ', 0)).toBe('Harbour Pilot & Söner');
    expect(companyTyped('purser at Kelpline', 0)).toBe('Kelpline');
    expect(companyTyped('at Kelpline', 0)).toBe('Kelpline');
    expect(companyTyped('Purser At Kelpline', 0)).toBe('Kelpline');
    expect(companyTyped('Night cook AT sea at Kelpline Ports', 0)).toBe('Kelpline Ports');
    // Only a word of its own is an "at", and only with a name after it.
    expect(companyTyped('Seat Kelpline', 0)).toBe('Seat Kelpline');
    expect(companyTyped('kelpline at', 0)).toBe('Kelpline At');
  });

  it('starts with capitals where they typed none, and is as they typed it with any', () => {
    expect(companyTyped('kelpline ports', 0)).toBe('Kelpline Ports');
    expect(companyTyped('tide.app', 0)).toBe('Tide.app');
    expect(companyTyped('østlund', 0)).toBe('Østlund');
    expect(companyTyped('quaySide', 0)).toBe('quaySide');
    expect(companyTyped('Kelpline ports', 0)).toBe('Kelpline ports');
  });

  it('is only one word, or one after “at”, where a few jobs have them', () => {
    expect(companyTyped('kelpline', 3)).toBe('Kelpline');
    expect(companyTyped('night purser', 3)).toBeUndefined();
    expect(companyTyped('purser at kelpline ports', 3)).toBe('Kelpline Ports');
  });

  it('is none in a sentence, nor in words that name nothing', () => {
    expect(companyTyped('one two three four', 0)).toBe('One Two Three Four');
    expect(companyTyped('one two three four five', 0)).toBeUndefined();
    expect(companyTyped('purser at !', 0)).toBeUndefined();
    expect(companyTyped(' ', 0)).toBeUndefined();
  });
});

describe('what’s said of looking for it', () => {
  const none = { places: ['SE'], isSearch: true, elsewhere: 0 };
  const at = (is: 'offered' | 'looking' | 'not-found' | 'no-answer' | 'unkept') => ({
    ...none,
    looking: { name: 'Kelpline', is },
  });
  const OFFER = 'If Kelpline is a company, fillfree can look for its jobs.';

  it('is that it can be, in place of what to try, and still once that failed', () => {
    for (const is of ['offered', 'no-answer', 'unkept'] as const) {
      const said = noneFound(at(is));
      expect(said).toMatchObject({ title: 'No jobs match this search.', says: OFFER });
      expect(said.said).toBe(`No jobs match this search. ${OFFER}`);
    }
  });

  it('is that it’s being looked for, then that it isn’t there and what to do', () => {
    expect(noneFound(at('looking'))).toMatchObject({
      title: 'No jobs match this search.',
      says: 'Looking for Kelpline on the job boards…',
    });
    expect(noneFound(at('not-found'))).toMatchObject({
      title: 'fillfree couldn’t find Kelpline on the job boards it reads.',
      says: 'Its own site may lead to its jobs. Paste the address, and fillfree will look there.',
    });
  });

  describe('once they’ve pointed to where it is', () => {
    const site = { site: 'kelpline.example', address: 'https://kelpline.example/jobs' };
    const said = (is: LookingFor['is'], on: NonNullable<LookingFor['on']> = site) => {
      const { title, says } = noneFound({
        ...none,
        looking: { name: 'Kelpline', is, on },
      });
      return [title, says];
    };

    it('is that it’s looked on, by its name', () => {
      const long = 'This takes a few seconds.';
      expect(said('looking')).toEqual(['Looking on kelpline.example…', long]);
      expect(said('looking', { board: 'Ashby' })).toEqual(['Looking on Ashby…', long]);
    });

    it('is that it leads to no job board, or that no employer’s at that address on one', () => {
      expect(said('not-found')).toEqual([
        'kelpline.example doesn’t lead to a job board fillfree reads.',
        'Its jobs may be on the site itself. You can also try another page of it.',
      ]);
      expect(said('not-found', { board: 'Ashby' })).toEqual([
        'Ashby has no employer at that address.',
        'Check it, then try again.',
      ]);
    });

    it('is that they said no, and how to say yes', () => {
      expect(said('refused')).toEqual([
        'You didn’t allow kelpline.example, so fillfree hasn’t looked there.',
        'To look there, try again and say yes when your browser asks.',
      ]);
    });

    it('is still what to paste, where something else went wrong', () => {
      for (const is of ['unread', 'unasked', 'no-answer', 'unkept'] as const) {
        expect(said(is)).toEqual([
          'fillfree hasn’t found Kelpline yet.',
          whereWords({ name: 'Kelpline', is: 'not-found' }),
        ]);
      }
    });

    it('is asked for from then on, and before that only where its name didn’t find it', () => {
      const asks = (is: LookingFor['is']) => asksWhere({ name: 'Kelpline', is });
      const EACH = ['offered', 'looking', 'not-found', 'no-answer', 'unkept'] as const;
      expect(EACH.filter(asks)).toEqual(['not-found']);
      expect(asksWhere({ name: 'Kelpline', is: 'looking', on: site })).toBe(true);
    });
  });

  it('gives way to more in other countries, to its jobs, and to its empty board', () => {
    const kelpline = { name: 'Kelpline', count: 3, isMixed: false };
    expect(noneFound({ ...at('offered'), elsewhere: 1 }).says).toBe('1 in another country does.');
    expect(noneFound({ ...at('offered'), company: kelpline }).says).toMatch(/^Kelpline has 3 jobs/);
    expect(noneFound({ ...at('offered'), emptyBoard: 'Kelpline' }).title).toMatch(/has nothing/);
  });

  it('is how many jobs it has, once it’s found', () => {
    expect(foundWords('Kelpline', 1_200)).toBe(
      'Kelpline added. Its 1,200 open jobs are in your list.',
    );
    expect(foundWords('Kelpline', 1)).toBe('Kelpline added. Its one open job is in your list.');
    expect(foundWords('Kelpline', 0)).toBe('Kelpline added to your feed.');
    expect(lookWords({ name: 'Kelpline', is: 'offered' })).toBe(OFFER);
  });
});
