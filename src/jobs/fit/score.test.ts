import { describe, expect, it } from 'vitest';
import { Profile, type ProfileInput } from '../../profiles/profile';
import { titleWords, type PostingAsks, type Term } from './asks';
import { fitter, tableFitter } from './fit';
import { type Asked, scorer } from './score';
import { manyTitles } from './titles';
import { earnedInAll, wordShares } from './shares';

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
  // One title says the kind of work, and another what in.
  {
    profile: profileOf({
      ...PLANNER,
      experience: [...PLANNER.experience, role('Chart Engineer', '2019-01')],
      headline: 'Mooring',
    }),
  },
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
const TITLES = [
  ...['Fleet Planner', 'Senior Harbour Pilot', 'Deckhand', 'Pilot (Night)', 'Senior'],
  ...['Mooring Engineer', 'Sonar Engineer', 'Engineer, Tide Tables', 'Mooring'],
  ...['Fleet Manager', 'Night Pilot'],
];

const titleAt = (at: number) => TITLES[at % TITLES.length] ?? '';

/** What postings ask, each thing in no step with the others, and some of it not at all. */
const POSTINGS = Array.from({ length: 600 }, (_, at): PostingAsks => {
  const terms = TERMS.filter((_key, place) => (at * 5 + place * 11) % (place + 3) === 0).map(
    (key, place) => term(key, 1 + ((at + place) % 7), (at + place) % 4 !== 0),
  );
  return {
    ...{ title: titleWords(titleAt(at)), terms: at % 13 === 5 ? [] : terms },
    ...(at % 4 === 1 && { years: at % 9 }),
    ...(at % 6 === 2 && { degree: at % 12 === 2 ? 'bachelor' : 'master' }),
    languages: [[], [], ['Norwegian'], ['English', 'Swedish'], ['Swedish']][at % 7] ?? [],
  };
});

/** What a table has of a posting's asks: all but which words. */
const askedOf = (asks: PostingAsks): Asked => {
  const { title, years, degree, languages } = asks;
  return {
    ...{ title, total: earnedInAll(wordShares(asks)), languages },
    ...(years !== undefined && { years }),
    ...(degree !== undefined && { degree }),
  };
};
/** What those of some words earn that a posting asks for. */
const sharesFor = (asks: PostingAsks, words: ReadonlySet<string>) =>
  new Map([...wordShares(asks)].filter(([word]) => words.has(word)));

describe('scoring many jobs against one profile', () => {
  it('gives each the score of its fit, from what its words earn alone', () => {
    for (const person of PEOPLE) {
      const its = scorer(person);
      const fit = fitter(person);
      if (its === undefined || fit === undefined) throw new Error('Each has something to measure');
      const wanted = POSTINGS.map((asks) => fit(asks)?.score);
      const titled = its.titled(manyTitles(POSTINGS.map((_, at) => titleAt(at))));
      const scores = POSTINGS.map((asks, at) =>
        its.score({
          ...{
            total: earnedInAll(wordShares(asks)),
            earned: earnedInAll(sharesFor(asks, its.words)),
          },
          title: asks.title.length === 0 ? undefined : titled[at],
          ...its.met(asks),
        }),
      );
      expect(scores).toEqual(wanted);
      // Of every sort, and none for a posting that says too little.
      expect(new Set(wanted).size).toBeGreaterThan(30);
      expect(Math.max(...wanted.map((score = 0) => score))).toBeGreaterThan(70);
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

describe('the fit of one of a table’s jobs', () => {
  it('is that of its posting, but for its terms', () => {
    for (const person of PEOPLE) {
      const its = tableFitter(person);
      const fit = fitter(person);
      if (its === undefined || fit === undefined) throw new Error('Each has something to measure');
      const without = (one: ReturnType<typeof fit>) =>
        one && { ...one, fits: one.fits.filter(({ kind }) => kind !== 'terms'), words: [] };
      // Of so few terms that a point for them never leaves out another.
      const some = POSTINGS.filter((asks) => (fit(asks)?.fits.length ?? 0) < 3);
      expect(some.length).toBeGreaterThan(300);
      for (const asks of some) {
        const theirs = its.fit(askedOf(asks), sharesFor(asks, its.words));
        expect(without(theirs)).toEqual(without(fit(asks)));
        expect(theirs?.words ?? []).toEqual([]);
      }
    }
  });

  it('says which of their skills and certifications it asks for, the heaviest first', () => {
    const named = (...names: string[]) => names.map((name) => ({ id: name, name }));
    const profile = profileOf({
      headline: 'Mooring and tide tables',
      skills: named('Route planning', 'route-planning', 'C++', 'Sonar', 'Night charts', 'Tide'),
      certifications: named('ECDIS'),
    });
    const its = tableFitter({ profile, now: NOW });
    const said = (...terms: Term[]) => {
      const asks = { ...{ title: [], languages: [] }, terms };
      const points = its?.fit(askedOf(asks), sharesFor(asks, its.words))?.fits ?? [];
      return points.flatMap((point) => (point.kind === 'terms' ? point.terms : []));
    };
    const all = [term('c++', 3, true), term('ecdis', 5, true), term('route planning', 6, true)];
    expect(said(...all)).toEqual(['Route planning', 'ECDIS', 'C++']);
    expect(said(...all, term('sonar', 9, true))).toEqual(['Sonar', 'Route planning', 'ECDIS']);
    // One that's only partly asked for isn't, nor one whose words are asked for apart.
    expect(said(term('chart', 4, true), term('deck', 1, true))).toEqual([]);
    expect(said(term('night', 4, true), term('sea chart', 6, true))).toEqual([]);
    // Nor is what their other words say, which could be anything.
    expect(said(term('mooring', 4, true))).toEqual([]);
  });

  it('isn’t worked out for a profile with nothing to measure', () => {
    expect(tableFitter({ profile: profileOf({}), now: NOW })).toBeUndefined();
  });
});
