import { describe, expect, it } from 'vitest';
import { fitWords, gapWords } from './fit-words';

describe('a fit in words', () => {
  it('says where the title is in the profile', () => {
    expect(fitWords({ kind: 'title', title: 'Fleet Planner', from: 'role' })).toBe(
      'Your roles include Fleet Planner, its title.',
    );
    expect(fitWords({ kind: 'title', title: 'Harbour pilot', from: 'headline' })).toBe(
      'Your headline has its title.',
    );
    expect(fitWords({ kind: 'title', title: 'A pilotage role', from: 'wants' })).toBe(
      'What you want next has its title.',
    );
  });

  it('lists the terms it asks for that the profile has, as a sentence', () => {
    expect(fitWords({ kind: 'terms', terms: ['route planning', 'AIS', 'port logistics'] })).toBe(
      'Route planning, AIS and port logistics, which it asks for.',
    );
    expect(fitWords({ kind: 'terms', terms: ['ECDIS', 'AIS'] })).toBe(
      'ECDIS and AIS, which it asks for.',
    );
    expect(fitWords({ kind: 'terms', terms: ['tidal modelling'] })).toBe(
      'Tidal modelling, which it asks for.',
    );
  });

  it('says the years, degree and languages it asks for that the profile meets', () => {
    expect(fitWords({ kind: 'years', have: 8, asked: 5 })).toBe(
      '8 years in your roles; it asks for 5.',
    );
    expect(fitWords({ kind: 'years', have: 1, asked: 1 })).toBe(
      '1 year in your roles; it asks for 1.',
    );
    expect(fitWords({ kind: 'degree', asked: 'bachelor' })).toBe(
      'A bachelor’s degree, which it asks for.',
    );
    expect(fitWords({ kind: 'degree', asked: 'associate' })).toBe(
      'An associate degree, which it asks for.',
    );
    expect(fitWords({ kind: 'language', language: 'Norwegian' })).toBe(
      'Norwegian, which it asks for.',
    );
  });

  it('says what it asks for that the profile doesn’t show', () => {
    expect(gapWords({ kind: 'years', asked: 7, have: 4 })).toBe('7 years; your roles add up to 4.');
    expect(gapWords({ kind: 'years', asked: 3 })).toBe(
      '3 years; your profile doesn’t say how many you have.',
    );
    expect(gapWords({ kind: 'degree', asked: 'master' })).toBe('A master’s degree.');
    expect(gapWords({ kind: 'degree', asked: 'doctorate' })).toBe('A doctorate.');
    expect(gapWords({ kind: 'language', language: 'danish' })).toBe('Danish.');
  });
});
