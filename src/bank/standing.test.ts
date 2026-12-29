import { describe, expect, it } from 'vitest';
import {
  answerWords,
  COUNTRY_CODES,
  countriesIn,
  countryCodeOf,
  countryName,
  shortCountryName,
  questionOf,
  regionCodeOf,
  REGIONS,
  Standing,
  standingEntry,
  standingKey,
} from './standing';

describe('standing answers', () => {
  it('saves each as the question fillfree asked, the answer in words, and the choice', () => {
    expect(standingEntry({ topic: 'work', country: 'GB', choice: 'sponsor' })).toEqual({
      shelf: 'answers',
      profileId: null,
      category: 'work-authorization',
      question: 'Can you work in the United Kingdom?',
      words: 'Only with sponsorship',
      taps: ['sponsor'],
      standing: { topic: 'work', country: 'GB', choice: 'sponsor' },
    });
    expect(standingEntry(Standing.parse({ topic: 'moving', choice: 'yes' }))).toMatchObject({
      category: 'relocation',
      question: 'Would you move for a job?',
      words: 'Open to it',
    });
    expect(standingEntry(Standing.parse({ topic: 'veteran', choice: 'not-say' }))).toMatchObject({
      category: 'veteran-status',
      words: 'Prefer not to say',
    });
  });

  it('says a start date and a salary range in words', () => {
    const start = Standing.parse({ topic: 'start', choice: 'date', date: '2027-03-03' });
    const range = { currency: 'GBP', min: 45_000, max: 60_000, per: 'year' };
    const salary = Standing.parse({ topic: 'salary', choice: 'range', range });

    // The day in the browser's language, or the one asked for.
    expect(answerWords(start, 'en-GB')).toBe('From 3 March 2027');
    expect(answerWords(start, 'en-US')).toBe('From March 3, 2027');
    expect(answerWords(start)).toBe(
      `From ${new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(2027, 2, 3))}`,
    );
    expect(answerWords(salary)).toBe('£45,000 to £60,000 a year');
    // Pence shown when there are some.
    const hourly = { currency: 'GBP', min: 25.5, max: 30, per: 'hour' };
    expect(answerWords(Standing.parse({ topic: 'salary', choice: 'range', range: hourly }))).toBe(
      '£25.50 to £30 an hour',
    );
    expect(answerWords(Standing.parse({ topic: 'salary', choice: 'per-job' }))).toBe(
      'Decide per job',
    );
  });

  it('keeps a date with "pick a date" and a range with "set a range", and neither without', () => {
    const backwards = { currency: 'GBP', min: 60_000, max: 45_000, per: 'year' };
    for (const wrong of [
      { topic: 'start', choice: 'date' },
      { topic: 'start', choice: 'now', date: '2027-03-03' },
      { topic: 'salary', choice: 'range' },
      { topic: 'salary', choice: 'range', range: backwards },
      { topic: 'work', country: 'United Kingdom', choice: 'yes' },
      {
        topic: 'salary',
        choice: 'range',
        range: { currency: 'GBP', min: 25.555, max: 30, per: 'hour' },
      },
      // Ethnicity's groups come with "groups", at least one, each once, and only with it.
      { topic: 'ethnicity', choice: 'black' },
      { topic: 'ethnicity', choice: 'groups' },
      { topic: 'ethnicity', choice: 'groups', groups: [] },
      { topic: 'ethnicity', choice: 'groups', groups: ['white', 'white'] },
      { topic: 'ethnicity', choice: 'not-say', groups: ['white'] },
    ]) {
      expect(Standing.safeParse(wrong).success).toBe(false);
    }
  });

  it('says ethnicity’s groups in the order they’re offered, and saves the rest as asked', () => {
    const groups = Standing.parse({
      topic: 'ethnicity',
      choice: 'groups',
      groups: ['white', 'black'],
    });
    expect(answerWords(groups)).toBe('Black or African, White');
    expect(answerWords(Standing.parse({ topic: 'ethnicity', choice: 'not-say' }))).toBe(
      'Prefer not to say',
    );
    expect(standingEntry(Standing.parse({ topic: 'pronouns', choice: 'they' }))).toMatchObject({
      category: 'demographics',
      question: 'What are your pronouns?',
      words: 'They/them',
    });
    expect(standingEntry(Standing.parse({ topic: 'religion', choice: 'none' }))).toMatchObject({
      question: 'What is your religion or belief?',
      words: 'No religion',
    });
  });

  it('saves where else they could work as one answer, for every country they haven’t named', () => {
    expect(standingEntry({ topic: 'elsewhere', choice: 'sponsor' })).toMatchObject({
      category: 'visa-sponsorship',
      question: 'Can you work in any other country?',
      words: 'I’d need sponsorship',
      taps: ['sponsor'],
    });
    expect(answerWords({ topic: 'elsewhere', choice: 'ask' })).toBe('Ask me each time');
    expect(standingKey({ topic: 'elsewhere', choice: 'ask' })).toBe('elsewhere');
    expect(questionOf('elsewhere').label).toBe('Everywhere else');
  });

  it('knows one answer a question, and one a country for work', () => {
    expect(standingKey({ topic: 'work', country: 'NG', choice: 'yes' })).toBe('work:NG');
    expect(standingKey(Standing.parse({ topic: 'start', choice: 'now' }))).toBe('start');
    expect(questionOf('work', 'NG')).toEqual({
      label: 'Work in Nigeria',
      question: 'Can you work in Nigeria?',
    });
    expect(questionOf('work', 'US').label).toBe('Work in the United States');
  });
});

describe("a country's code from its name", () => {
  it('reads the names the browser gives, long and short, and the ones resumes use', () => {
    expect(countryCodeOf('Nigeria')).toBe('NG');
    expect(countryCodeOf(' nigeria ')).toBe('NG');
    expect(countryCodeOf('United Kingdom')).toBe('GB');
    expect(countryCodeOf('the UK')).toBe('GB');
    expect(countryCodeOf('England')).toBe('GB');
    expect(countryCodeOf('United States')).toBe('US');
    expect(countryCodeOf('U.S.A.')).toBe('US');
    expect(countryCodeOf('The Netherlands')).toBe('NL');
    expect(countryCodeOf("Côte d'Ivoire")).toBe('CI');
    expect(countryCodeOf('Cote d’Ivoire')).toBe('CI');
    expect(countryCodeOf('Czech Republic')).toBe('CZ');
    expect(countryCodeOf('constructor')).toBeUndefined();
  });

  it('reads each short form the resume reader takes for a country', () => {
    const forms = ['uk', 'u.k.', 'us', 'u.s.', 'usa', 'u.s.a.', 'uae', 'england', 'scotland'];
    expect(forms.map((form) => countryCodeOf(form.toUpperCase()))).toEqual([
      'GB',
      'GB',
      'US',
      'US',
      'US',
      'US',
      'AE',
      'GB',
      'GB',
    ]);
  });

  it("reads a name as its country's current code, never an old one the browser still names", () => {
    const names = ['Germany', 'Serbia', 'Vietnam', 'Yemen', 'Zimbabwe', 'Vanuatu', 'Curaçao'];
    expect(names.map(countryCodeOf)).toEqual(['DE', 'RS', 'VN', 'YE', 'ZW', 'VU', 'CW']);
    expect(countryCodeOf('Myanmar (Burma)')).toBe('MM');
    expect(countryCodeOf('Myanmar')).toBe('MM');
    expect(COUNTRY_CODES).not.toContain('DD');
    expect(COUNTRY_CODES).toContain('DE');
  });

  it('names no country for a place that is none', () => {
    expect(countryCodeOf('')).toBeUndefined();
    expect(countryCodeOf('Lagos')).toBeUndefined();
    expect(countryCodeOf('OR')).toBeUndefined();
    expect(countryCodeOf('Remote')).toBeUndefined();
    // Regions the browser names aren't countries; the EU and EEA is read as a region, below.
    expect(countryCodeOf('European Union')).toBeUndefined();
    expect(countryCodeOf('Unknown Region')).toBeUndefined();
  });
});

describe('the EU and EEA, as one place to work', () => {
  it('is the 27 EU countries and Iceland, Liechtenstein and Norway, each a country', () => {
    const members = REGIONS['EU']?.members ?? [];
    expect(members).toHaveLength(30);
    expect(new Set(members).size).toBe(30);
    expect(members.filter((code) => !COUNTRY_CODES.includes(code))).toEqual([]);
    expect(members).toEqual(expect.arrayContaining(['DE', 'GR', 'IS', 'LI', 'NO']));
    expect(members).not.toEqual(expect.arrayContaining(['CH']));
    expect(members).not.toEqual(expect.arrayContaining(['GB']));
  });

  it('is named as a sentence needs it, in the question and the saved list', () => {
    expect(countryName('EU')).toBe('the EU and EEA');
    expect(['GB', 'US', 'SE', 'NL', 'EU'].map(shortCountryName)).toEqual([
      'the UK',
      'the US',
      'Sweden',
      'the Netherlands',
      'the EU and EEA',
    ]);
    expect(questionOf('work', 'EU')).toEqual({
      label: 'Work in the EU and EEA',
      question: 'Can you work in the EU and EEA?',
    });
  });

  it('is read from the words people write for it, and nothing else is', () => {
    for (const name of [
      'EU',
      'EEA',
      'EU and EEA',
      'EU/EEA',
      'the European Union',
      'European Economic Area',
    ]) {
      expect(regionCodeOf(name)).toBe('EU');
    }
    // And its names in the list, picked or not.
    expect(regionCodeOf('European Union and EEA')).toBe('EU');
    expect(regionCodeOf('European Union and EEA (30 countries)')).toBe('EU');
    expect(regionCodeOf('Europe')).toBeUndefined();
    expect(regionCodeOf('Germany')).toBeUndefined();
  });
});

describe('the countries a sentence names', () => {
  it('finds a country by its name, the way forms ask', () => {
    expect(countriesIn('Are you legally authorized to work in the United States?')).toEqual(['US']);
    expect(countriesIn('Do you have the right to work in the United Kingdom?')).toEqual(['GB']);
    expect(countriesIn('Are you eligible to work in Kenya without sponsorship?')).toEqual(['KE']);
    expect(countriesIn('Are you authorised to work in Côte d’Ivoire?')).toEqual(['CI']);
    expect(countriesIn('Will you need a visa to work in the Netherlands?')).toEqual(['NL']);
  });

  it('reads a short name only in capitals: "us" is a word, "US" a country', () => {
    expect(countriesIn('Are you authorized to work in the US?')).toEqual(['US']);
    expect(countriesIn('Are you authorized to work in the U.S.?')).toEqual(['US']);
    expect(countriesIn('Can you work in the UK?')).toEqual(['GB']);
    expect(countriesIn('Are you able to work for us?')).toEqual([]);
    expect(countriesIn('Does your visa need a USB key?')).toEqual([]);
  });

  it('lets a longer name win over a shorter one inside it', () => {
    expect(countriesIn('Can you work in South Sudan?')).toEqual(['SS']);
    expect(countriesIn('Can you work in Guinea-Bissau?')).toEqual(['GW']);
    expect(countriesIn('Can you work in Papua New Guinea?')).toEqual(['PG']);
  });

  it('reads a place after "new" as a place of its own, unless it is the country’s name', () => {
    expect(countriesIn('Are you authorized to work in New Mexico?')).toEqual([]);
    expect(countriesIn('Can you work in New England?')).toEqual([]);
    // With a compass word between; without "new", it's the country's.
    expect(countriesIn('Are you authorized to work in New South Wales?')).toEqual([]);
    expect(countriesIn('Can you work in South Wales?')).toEqual(['GB']);
    expect(countriesIn('Can you work in New Zealand?')).toEqual(['NZ']);
  });

  it('finds the EU and EEA as the region, and every country a sentence names', () => {
    expect(countriesIn('Are you eligible to work in the EU?')).toEqual(['EU']);
    expect(countriesIn('Do you have the right to work in the European Union?')).toEqual(['EU']);
    expect(countriesIn('Can you work in the US or Canada?')).toEqual(['US', 'CA']);
    expect(countriesIn('Are you authorized to work in the country where this job is?')).toEqual([]);
  });
});
