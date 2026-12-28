import { describe, expect, it } from 'vitest';
import { Profile, type ProfileInput } from '../../profiles/profile';
import { titleWords, type PostingAsks, type Term } from './asks';
import { fitter } from './fit';
import { scorer } from './score';
import { wordShares } from './shares';

const NOW = new Date('2027-03-01');
const profileOf = (input: Partial<ProfileInput>) =>
  Profile.parse({ id: 'p', createdAt: 0, updatedAt: 0, name: 'Harbours', ...input });
const role = (title: string, start: string, ...highlights: string[]) => ({
  ...{ id: title, company: 'Northwind Freight', title, start, current: true, highlights },
});
const PLANNER = profileOf({
  experience: [role('Fleet Planner', '2020-01', 'Quay-to-quay sailing plans, tide tables, C++')],
  skills: [{ id: 's', name: 'Sonar charts' }],
  education: [{ id: 'd', institution: 'Harbour College', degree: 'BSc', field: 'Tides' }],
  languages: [{ id: 'l', name: 'Norwegian' }],
});
const PEOPLE = [
  { profile: PLANNER },
  { profile: PLANNER, wants: 'Harbour pilot' },
  // No dates, degree or languages but the one it's written in.
  { profile: profileOf({ headline: 'Pilot', skills: [{ id: 's', name: 'Tide tables' }] }) },
].map((person) => ({ ...person, now: NOW }));

const term = (key: string, weight: number, asked: boolean): Term => ({
  ...{ key, shown: key, weight, asked },
});
const TERMS = [
  'sailing plan',
  'tide table',
  'quay to quay',
  'c++',
  'sonar',
  'mooring line',
  'tide',
];
const TITLES = ['Fleet Planner', 'Senior Harbour Pilot', 'Deckhand', 'Pilot (Night)', 'Senior'];

/** What postings ask, each thing in no step with the others, and some of it not at all. */
const POSTINGS = Array.from({ length: 600 }, (_, at): PostingAsks => {
  const terms = TERMS.filter((_key, place) => (at * 5 + place * 11) % (place + 3) === 0).map(
    (key, place) => term(key, 1 + ((at + place) % 7), (at + place) % 4 !== 0),
  );
  return {
    ...{ title: titleWords(TITLES[at % TITLES.length] ?? ''), terms: at % 13 === 5 ? [] : terms },
    ...(at % 4 === 1 && { years: at % 9 }),
    ...(at % 6 === 2 && { degree: at % 12 === 2 ? 'bachelor' : 'master' }),
    languages: [[], [], ['Norwegian'], ['English', 'Swedish'], ['Swedish']][at % 7] ?? [],
  };
});

describe('scoring many jobs against one profile', () => {
  it('gives each the score of its fit, from what its words earn alone', () => {
    for (const person of PEOPLE) {
      const its = scorer(person);
      const fit = fitter(person);
      if (its === undefined || fit === undefined) throw new Error('Each has something to measure');
      const wanted = POSTINGS.map((asks) => fit(asks)?.score);
      const scores = POSTINGS.map((asks) => {
        const shares = [...wordShares(asks)];
        const sum = (some: typeof shares) => some.reduce((all, [, share]) => all + share, 0);
        const { title, years, degree, languages } = asks;
        return its.score(
          {
            ...{ title, total: sum(shares), languages },
            ...(years !== undefined && { years }),
            ...(degree !== undefined && { degree }),
          },
          sum(shares.filter(([word]) => its.words.has(word))),
        );
      });
      expect(scores).toEqual(wanted);
      // Of every sort, and none for a posting that says too little.
      expect(new Set(wanted).size).toBeGreaterThan(30);
      expect(wanted).toContain(100);
      expect(wanted).toContain(undefined);
    }
  });

  it('isn’t worked out for a profile with nothing to measure', () => {
    expect(scorer({ profile: profileOf({}), now: NOW })).toBeUndefined();
  });

  it('goes by single words, as the index has them', () => {
    const words = scorer({ profile: PLANNER, now: NOW })?.words ?? new Set();
    // A hyphen's parts apart, and what a certificate or a school says too.
    for (const word of ['fleet', 'quay', 'c++', 'chart', 'bsc', 'tide']) {
      expect(words.has(word), word).toBe(true);
    }
    expect([...words].filter((word) => word.includes(' '))).toEqual([]);
  });
});
