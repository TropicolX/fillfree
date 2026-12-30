import { describe, expect, it } from 'vitest';
import { Profile, type ProfileInput } from '../../profiles/profile';
import { keyOf, wordsOf, type PostingAsks, type Term } from './asks';
import { fitter } from './fit';

const NOW = new Date('2026-12-11');

const term = (shown: string, weight: number, asked = true): Term => ({
  key: keyOf(wordsOf(shown)),
  shown,
  weight,
  asked,
});

/** A posting for a fleet planner asking for two things, five years and a bachelor's. */
const ASKS: PostingAsks = {
  title: ['fleet', 'planner'],
  terms: [term('Route planning', 3), term('ECDIS', 3)],
  years: 5,
  degree: 'bachelor',
  languages: ['Norwegian'],
};

const profileOf = (input: Partial<ProfileInput>) =>
  Profile.parse({ id: 'p', createdAt: 0, updatedAt: 0, name: 'Pilotage roles', ...input });

const role = (title: string, start: string, ...highlights: string[]) => ({
  id: title,
  company: 'Northwind Freight',
  title,
  start,
  current: true,
  highlights,
});

const PLANNER = profileOf({
  experience: [role('Fleet Planner', '2018-01', 'Route planning for twelve ferries')],
  skills: [{ id: 's', name: 'ECDIS' }],
  education: [{ id: 'd', institution: 'Harbour College', degree: 'BSc', field: 'Navigation' }],
  languages: [{ id: 'l', name: 'Norwegian' }],
});

/** A posting that says plenty of what it asks for, and someone who has it all. */
const PLENTY: PostingAsks = {
  ...ASKS,
  terms: ['Sonar', 'AIS', 'Radar', 'Mooring', 'Pilotage', 'Dredging', 'Buoys', 'Charts'].map(
    (shown) => term(shown, 5),
  ),
};
const EXPERT = profileOf({
  ...PLANNER,
  skills: PLENTY.terms.map(({ shown }) => ({ id: shown, name: shown })),
});

const fitOf = (profile: Profile, asks: PostingAsks = ASKS, wants?: string) =>
  fitter({ profile, now: NOW, ...(wants !== undefined && { wants }) })?.(asks);

describe('a job’s fit against a profile', () => {
  it('scores 0 to 100: its key terms, then its title, then the years, degree and languages', () => {
    expect(fitOf(EXPERT, PLENTY)?.score).toBe(97);
    // Half the terms' weight earns 64% of their 60.
    const half = profileOf({ ...EXPERT, skills: EXPERT.skills.slice(4) });
    expect(fitOf(half, PLENTY)?.score).toBe(78);
    // None of the terms, the title or any of the three it asks.
    const other = profileOf({ experience: [role('Deckhand', '2025-01', 'Night watches')] });
    expect(fitOf(other, PLENTY)?.score).toBe(1);
  });

  it('is surer of it the more its posting says', () => {
    const saying = (count: number) => ({ ...PLENTY, terms: PLENTY.terms.slice(0, count) });
    const counts = [0, 1, 2, 4, 8];
    // All theirs, from what its title alone says of someone.
    expect(counts.map((count) => fitOf(EXPERT, saying(count))?.score)).toEqual([
      67, 82, 88, 94, 97,
    ]);
    // And with none of them theirs, down from the same.
    const without = profileOf({ ...EXPERT, skills: [] });
    expect(counts.map((count) => fitOf(without, saying(count))?.score)).toEqual([
      67, 60, 56, 51, 47,
    ]);
  });

  it('counts the title where one of their roles, their headline or what they want next has it', () => {
    const asks = { ...ASKS, terms: [], years: undefined, degree: undefined, languages: [] };
    expect(fitOf(profileOf({ headline: 'Fleet planner and navigator' }), asks)?.score).toBe(67);
    // Nothing asked of years, degree or languages counts as all of it met: 15.
    const navigator = profileOf({ headline: 'Navigator' });
    expect(fitOf(navigator, asks)?.score).toBe(20);
    expect(fitOf(navigator, asks, 'A fleet planner role')?.score).toBe(67);
    // One of its two words, and all of theirs: two thirds alike.
    expect(fitOf(profileOf({ headline: 'Planner' }), asks)?.score).toBe(52);
    // And says which has it.
    expect(fitOf(profileOf({ headline: 'Fleet planner and navigator' }), asks)?.fits).toEqual([
      { kind: 'title', title: 'Fleet planner and navigator', from: 'headline' },
    ]);
    expect(fitOf(navigator, asks, 'A fleet planner role')?.fits).toEqual([
      { kind: 'title', title: 'A fleet planner role', from: 'wants' },
    ]);
  });

  it('is no more for a part the posting doesn’t say', () => {
    // It’s still of 100, so one that says next to nothing is never the best of them.
    expect(fitOf(PLANNER, { ...ASKS, terms: [] })?.score).toBe(67);
    // Without a title, the 25 for it aren’t there to have.
    expect(fitOf(EXPERT, { ...PLENTY, title: [] })?.score).toBe(70);
    expect(fitOf(PLANNER, { ...ASKS, title: [] })?.score).toBe(47);
  });

  it('has no fit for a posting with neither key terms nor a title to measure', () => {
    expect(fitOf(PLANNER, { ...ASKS, terms: [], title: [] })).toBeUndefined();
  });

  it('counts only the terms it asks for, where it says what it asks', () => {
    const asked = { ...ASKS, terms: [term('Route planning', 3)] };
    const asks = { ...ASKS, terms: [...asked.terms, term('Tide tables', 9, false)] };
    expect(fitOf(PLANNER, asks)?.score).toBe(77);
    expect(fitOf(PLANNER, asks)).toEqual(fitOf(PLANNER, asked));
    expect(fitOf(PLANNER, asks)?.words).toEqual([]);
  });

  it('says one of theirs the posting only mentions among what fits', () => {
    const asks = { ...ASKS, terms: [term('Route planning', 3), term('ECDIS', 1, false)] };
    expect(fitOf(PLANNER, asks)?.fits[1]).toEqual({
      kind: 'terms',
      terms: ['Route planning', 'ECDIS'],
    });
  });

  it('measures the next job that asks for the same as it did the first', () => {
    const fit = fitter({ profile: PLANNER, now: NOW });
    const terms = [term('ECDIS', 3), term('Night route planning', 2), term('Mooring', 1)];
    const first = fit?.({ ...ASKS, terms });
    expect(first?.words).toEqual(['Mooring']);
    expect(fit?.({ ...ASKS, terms })).toEqual(first);
  });

  it('gives a longer term’s weight by how many of its words the profile uses', () => {
    const fit = fitOf(PLANNER, { ...ASKS, terms: [term('Night route planning', 4)] });
    // 64 of the 96 it earns, with the title, years, degree and language met.
    expect(fit?.score).toBe(74);
    // Most of it is theirs, so it isn't a word they don't use.
    expect(fit?.words).toEqual([]);
    // One word of the three is still something they don't show.
    const night = fitOf(PLANNER, { ...ASKS, terms: [term('Night tide planning', 4)] });
    expect(night?.score).toBe(68);
    expect(night?.words).toEqual(['Night tide planning']);
  });

  it('counts a term’s words wherever the profile uses them, and names it only as it’s said', () => {
    const apart = profileOf({
      ...PLANNER,
      experience: [role('Fleet Planner', '2018-01', 'Planning crews', 'A new route')],
    });
    expect(fitOf(apart)?.score).toBe(fitOf(PLANNER)?.score);
    expect(fitOf(PLANNER)?.fits[1]).toEqual({ kind: 'terms', terms: ['Route planning', 'ECDIS'] });
    expect(fitOf(apart)?.fits[1]).toEqual({ kind: 'terms', terms: ['ECDIS'] });
    expect(fitOf(apart)?.words).toEqual([]);
  });

  it('comes to the same whichever order its terms are in', () => {
    const terms = [
      term('Route planning', 0.75),
      term('Night tide tables', 1.5),
      term('ECDIS', 0.5),
      term('Harbour-to-harbour crew planning', 4),
    ];
    const [first, last] = [terms, terms.toReversed()].map(
      (each) => fitOf(PLANNER, { ...ASKS, terms: each })?.score,
    );
    expect(first).toBe(last);
    expect(first).toBe(68);
  });

  it('gives nothing for the small words of a term with hyphens', () => {
    const terms = ['ECDIS', 'Quay-to-quay sailing', 'In-house charts', 'On-call'].map((shown) =>
      term(shown, 3),
    );
    const says = (summary: string) => fitOf(profileOf({ ...PLANNER, summary }), { ...ASKS, terms });
    const plain = says('Pilotage.');
    expect(plain?.words).toEqual(['Quay-to-quay sailing', 'In-house charts', 'On-call']);
    expect(says('Moved to work on pilotage in May.')).toEqual(plain);
    // One with no other words is still told by them.
    const only = { ...ASKS, terms: [term('On-to', 3)] };
    expect(fitOf(PLANNER, only)?.words).toEqual(['On-to']);
    expect(fitOf(profileOf({ ...PLANNER, summary: 'Moved on to pilotage.' }), only)?.words).toEqual(
      [],
    );
  });

  it('matches a term in any case, with accents or hyphens, singular or plural', () => {
    const asks = { ...ASKS, terms: [term('Chart systems', 3), term('Sjöfart', 3)] };
    const skills = ['Chart-System', 'SJOFART'].map((name) => ({ id: name, name }));
    expect(fitOf(profileOf({ ...PLANNER, skills }), asks)?.words).toEqual([]);
  });

  it('says what fits, the title first, then its three heaviest terms, then what it asks', () => {
    const asks = {
      ...ASKS,
      terms: [term('ECDIS', 5), term('Route planning', 3), term('Sonar', 2), term('AIS', 1)],
    };
    const skills = ['ECDIS', 'AIS', 'Sonar'].map((name) => ({ id: name, name }));
    const profile = profileOf({ ...PLANNER, skills });
    expect(fitOf(profile, asks)?.fits).toEqual([
      { kind: 'title', title: 'Fleet Planner', from: 'role' },
      { kind: 'terms', terms: ['ECDIS', 'Route planning', 'Sonar'] },
      { kind: 'years', have: 8, asked: 5 },
    ]);
  });

  it('says what it asks that the profile doesn’t show, and how many years their roles add up to', () => {
    const newer = profileOf({ experience: [role('Fleet Planner', '2024-06')] });
    // A language first, as it costs the most.
    expect(fitOf(newer)?.gaps).toEqual([
      { kind: 'language', language: 'Norwegian' },
      { kind: 'years', asked: 5, have: 2 },
      { kind: 'degree', asked: 'bachelor' },
    ]);
    const undated = profileOf({
      experience: [{ ...role('Fleet Planner', '2024-06'), start: null }],
    });
    expect(fitOf(undated)?.gaps[1]).toEqual({ kind: 'years', asked: 5 });
  });

  it('takes a job that asks for no years, such as “0 to 2 years”, as one that says nothing of them', () => {
    const undated = profileOf({
      ...PLANNER,
      experience: [{ ...role('Fleet Planner', '2024-06'), start: null }],
    });
    for (const profile of [PLANNER, undated]) {
      const fit = fitOf(profile, { ...ASKS, years: 0 });
      expect(fit).toEqual(fitOf(profile, { ...ASKS, years: undefined }));
      expect(fit?.score).toBeGreaterThan(0);
    }
    expect(fitOf(PLANNER, { ...ASKS, years: 1 })?.fits).toContainEqual({
      ...{ kind: 'years', have: 8, asked: 1 },
    });
  });

  it('halves the number of a job in a language that isn’t theirs, once however many it asks', () => {
    const only = { ...ASKS, years: undefined, degree: undefined };
    const asksFor = (...languages: string[]) => fitOf(PLANNER, { ...only, languages });
    expect(asksFor('Norwegian')?.score).toBe(83);
    // All 15 of what it asks are gone too, and the rest is halved: never a strong fit.
    expect(asksFor('German')?.score).toBe(34);
    expect(asksFor('German', 'Finnish')?.score).toBe(34);
    // One of the two: 75.7 without the halving.
    expect(asksFor('Norwegian', 'German')?.score).toBe(38);
  });

  it('says a language holds it back most where speaking it would give back the most', () => {
    const asks = { ...ASKS, languages: ['German'] };
    const german = { kind: 'asks', gap: { kind: 'language', language: 'German' } };
    expect(fitOf(PLANNER, asks)?.held).toEqual(german);
    // Half its terms are missing too, which costs less than the language does.
    expect(fitOf(profileOf({ ...PLANNER, skills: [] }), asks)?.held).toEqual(german);
    // With none of its terms or its title, speaking it would give back next to nothing.
    const other = profileOf({ ...PLANNER, experience: [role('Deckhand', '2018-01')], skills: [] });
    expect(fitOf(other, asks)?.held).toEqual({ kind: 'terms' });
    // With one of four terms, it's by the language's own points that it would give back the most.
    const terms = ['ECDIS', 'Tidal models', 'Dredging', 'Mooring'].map((shown) => term(shown, 1));
    const alone = { ...asks, terms, years: undefined, degree: undefined };
    const oneTerm = profileOf({ ...other, skills: PLANNER.skills });
    const [without, speaking] = [
      oneTerm,
      profileOf({ ...oneTerm, languages: [{ id: 'g', name: 'German' }] }),
    ].map((profile) => fitOf(profile, alone));
    const every = profileOf({
      ...oneTerm,
      skills: terms.map(({ shown }) => ({ id: shown, name: shown })),
    });
    expect([without?.score, speaking?.score, fitOf(every, alone)?.score]).toEqual([5, 25, 13]);
    expect(without?.held).toEqual(german);
  });

  it('takes the language a profile is written in as theirs, listed or not', () => {
    const asks = { ...ASKS, languages: ['German'] };
    const summary =
      'Ich plane die Routen der Fähren und bin mit dem Wetter auf der See vertraut, mit den Lotsen im Hafen und auf der Brücke.';
    expect(fitOf(PLANNER, asks)?.gaps).toEqual([{ kind: 'language', language: 'German' }]);
    expect(fitOf(profileOf({ ...PLANNER, summary }), asks)?.gaps).toEqual([]);
  });

  it('takes a language by its other name, or a name that says which kind', () => {
    const speaks = (name: string) => profileOf({ ...PLANNER, languages: [{ id: name, name }] });
    for (const [theirs, asked] of [
      ['Mandarin', 'Chinese'],
      ['Chinese', 'Mandarin'],
      ['Farsi', 'Persian'],
      ['Tagalog', 'Filipino'],
      ['Mandarin Chinese', 'Chinese'],
      ['Chinese (Simplified)', 'Chinese'],
      ['Brazilian Portuguese', 'Portuguese'],
      ['norwegian bokmål', 'Norwegian'],
    ] as const) {
      expect(fitOf(speaks(theirs), { ...ASKS, languages: [asked] })?.gaps).toEqual([]);
    }
    expect(fitOf(speaks('Mandarin'), { ...ASKS, languages: ['Persian'] })?.gaps).toEqual([
      { kind: 'language', language: 'Persian' },
    ]);
  });

  it('takes a higher degree for the one asked, and not a lower one', () => {
    const school = (degree: string) =>
      profileOf({ ...PLANNER, education: [{ id: 'd', institution: 'Harbour College', degree }] });
    expect(fitOf(school('MSc'))?.gaps).toEqual([]);
    expect(fitOf(school('Associate of Arts'))?.gaps).toEqual([
      { kind: 'degree', asked: 'bachelor' },
    ]);
  });

  it('lists the terms it asks for that the profile doesn’t use, the heaviest first, eight at most', () => {
    const many = Array.from({ length: 10 }, (_, at) => term(`Skill${String(at)}`, 10 - at));
    expect(fitOf(PLANNER, { ...ASKS, terms: many })?.words).toEqual(
      many.slice(0, 8).map((each) => each.shown),
    );
  });

  it('says what holds it back most: the part that cost it the most points', () => {
    // With everything it asks for theirs, nothing does.
    expect(fitOf(EXPERT, PLENTY)).not.toHaveProperty('held');
    // Neither of its title's words in their roles: all 25 of the title's points, more than two of
    // its eight terms cost.
    const deckhand = { ...EXPERT, experience: [role('Deckhand', '2018-01')] };
    const without = (count: number) =>
      fitOf(profileOf({ ...deckhand, skills: EXPERT.skills.slice(count) }), PLENTY);
    expect(without(2)?.held).toEqual({ kind: 'title', part: false });
    expect(without(6)?.held).toEqual({ kind: 'terms' });
    // One of its two words: a third of the title's 25, the only part it lost.
    const planner = profileOf({ ...EXPERT, experience: [role('Planner', '2018-01')] });
    expect(fitOf(planner, PLENTY)?.held).toEqual({ kind: 'title', part: true });
    // Half the terms' weight: 18 of their 60.
    const half = profileOf({ ...EXPERT, skills: EXPERT.skills.slice(4) });
    expect(fitOf(half, PLENTY)?.held).toEqual({ kind: 'terms' });
    // Only what it asks: its first gap.
    const newer = profileOf({ ...EXPERT, experience: [role('Fleet Planner', '2024-06')] });
    expect(fitOf(newer, PLENTY)?.held).toEqual({
      kind: 'asks',
      gap: { kind: 'years', asked: 5, have: 2 },
    });
    // The title before what it asks, where both cost it 15: the same work, of another kind.
    const analyst = profileOf({ ...EXPERT, experience: [], headline: 'Fleet analyst' });
    const manager = { ...PLENTY, title: ['fleet', 'manager'], degree: undefined, languages: [] };
    expect(fitOf(analyst, manager)?.held).toEqual({ kind: 'title', part: true });
  });

  it('says its posting holds it back most where that says too little to tell by', () => {
    const little = { kind: 'little' };
    // All that it asks for is theirs, and it's only two things.
    expect(fitOf(PLANNER)?.held).toEqual(little);
    expect(fitOf(PLANNER, { ...ASKS, terms: [] })?.held).toEqual(little);
    // Or it has a title that says nothing.
    expect(fitOf(EXPERT, { ...PLENTY, title: [] })?.held).toEqual(little);
    // One word of three that isn't theirs costs less than there being so few.
    const one = { ...ASKS, terms: [term('Night route planning', 3)] };
    expect(fitOf(PLANNER, one)?.held).toEqual(little);
    // Nor is it the one word there is, though it isn't theirs, nor a title of another kind.
    const sonar = { ...ASKS, terms: [term('Sonar', 3)] };
    expect(fitOf(PLANNER, sonar)?.held).toEqual(little);
    const manager = { ...sonar, title: ['fleet', 'manager'] };
    expect(fitOf(PLANNER, manager)?.held).toEqual(little);
    // A language that isn't theirs costs more than either.
    const german = { kind: 'asks', gap: { kind: 'language', language: 'German' } };
    expect(fitOf(PLANNER, { ...manager, languages: ['German'] })?.held).toEqual(german);
    // Half of what says plenty, none of it theirs: that's what does.
    const half = { ...PLENTY, terms: PLENTY.terms.slice(0, 4) };
    expect(fitOf(profileOf({ ...EXPERT, skills: [] }), half)?.held).toEqual({ kind: 'terms' });
  });

  it('has no fit for a profile with nothing to measure', () => {
    expect(fitter({ profile: profileOf({}), now: NOW })).toBeUndefined();
    expect(fitter({ profile: profileOf({ summary: 'Ferries.' }), now: NOW })).toBeDefined();
  });
});
