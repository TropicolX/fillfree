import { describe, expect, it } from 'vitest';
import { fitWords, gapWords, heldWords, whyFits } from './fit-words';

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

  it('gives one thing for why: the words it asks for, else the strongest that fits', () => {
    const title = { kind: 'title', title: 'Fleet Planner', from: 'role' } as const;
    const terms = { kind: 'terms', terms: ['AIS'] } as const;
    const years = { kind: 'years', have: 8, asked: 5 } as const;
    expect(whyFits([title, terms, years])).toBe(terms);
    expect(whyFits([title, years])).toBe(title);
    expect(whyFits([])).toBeUndefined();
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

  it('says what holds its fit back most, and at 100 that nothing does', () => {
    const why = (fit: Parameters<typeof heldWords>[0]) => {
      const words = heldWords(fit);
      return words && [words.lead, words.why].filter(Boolean).join(' ');
    };
    const most = 'What holds its fit back most:';
    expect(why({ score: 40, held: { kind: 'title', part: false } })).toBe(
      `${most} its title isn’t in your roles.`,
    );
    expect(why({ score: 60, held: { kind: 'title', part: true } })).toBe(
      `${most} only part of its title is in your roles.`,
    );
    expect(why({ score: 55, held: { kind: 'terms' } })).toBe(
      `${most} it uses words your profile doesn’t.`,
    );
    expect(
      why({ score: 88, held: { kind: 'asks', gap: { kind: 'years', asked: 6, have: 2 } } }),
    ).toBe(`${most} it asks for 6 years, and your roles add up to 2.`);
    expect(why({ score: 88, held: { kind: 'asks', gap: { kind: 'years', asked: 1 } } })).toBe(
      `${most} it asks for 1 year, and your profile doesn’t say how many you have.`,
    );
    expect(
      why({ score: 92, held: { kind: 'asks', gap: { kind: 'degree', asked: 'associate' } } }),
    ).toBe(`${most} it asks for an associate degree.`);
    expect(
      why({ score: 92, held: { kind: 'asks', gap: { kind: 'language', language: 'finnish' } } }),
    ).toBe(`${most} it asks for Finnish.`);
    expect(heldWords({ score: 100 })).toEqual({
      why: 'Everything it asks for is in your profile.',
    });
    expect(heldWords({ score: 70 })).toBeUndefined();
  });
});
