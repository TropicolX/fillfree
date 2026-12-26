import { describe, expect, it } from 'vitest';
import { companyHere, companyReader, markedIn, wordsFor } from './here';

const LEVER = 'https://jobs.lever.co/harbour-ferries/abc/apply';

describe('the company an application is for', () => {
  it('is its job’s company, found by its board’s name for it too', () => {
    expect(
      companyHere(LEVER, { job: ' Harbour Ferries Ltd ', posting: 'Harbour Ferries' }),
    ).toEqual({ name: 'Harbour Ferries Ltd', names: ['Harbour Ferries Ltd'] });
    expect(companyHere(LEVER, { job: 'Coastal Crossings' })).toEqual({
      name: 'Coastal Crossings',
      names: ['Coastal Crossings', 'harbour-ferries'],
    });
  });

  it('is the name its posting gives it, where its job names none or isn’t known', () => {
    expect(companyHere(LEVER, { job: '', posting: 'Harbour Ferries' })).toEqual({
      name: 'Harbour Ferries',
      names: ['Harbour Ferries'],
    });
  });

  it('is the name its page’s title gives it on its own board, where neither does', () => {
    const title = 'Harbour Ferries - Deckhand';
    expect(companyHere(LEVER, { title })).toEqual({
      name: 'Harbour Ferries',
      names: ['Harbour Ferries'],
    });
    // Its posting's own name for it comes first; both are its names.
    const northwind = 'https://jobs.lever.co/northwind/abc/apply';
    expect(
      companyHere(northwind, { posting: 'Northwind Freight', title: 'Deckhand at Northwind' }),
    ).toEqual({ name: 'Northwind Freight', names: ['Northwind Freight', 'Northwind'] });
    // Another company's in the title, or a page on no board fillfree knows.
    expect(companyHere(LEVER, { title: 'Pier Cafe - Deckhand' })).toEqual({
      names: ['harbour-ferries'],
    });
    expect(companyHere('https://example.com/careers/deckhand', { title })).toBeUndefined();
  });

  it('is the one where its board always writes it, though its address names it another way', () => {
    expect(
      companyHere('https://harbour-ferries.jobs.personio.de/job/2904417/apply', {
        title: 'Deckhand | Jobs bei Studio Nord',
      }),
    ).toEqual({ name: 'Studio Nord', names: ['Studio Nord', 'harbour-ferries'] });
  });

  it('is the one on Recruitee’s form on a site of the employer’s own, where no board names it', () => {
    const title = 'Studio Nord - Deckhand - Application';
    expect(companyHere('https://jobs.example.com/o/deckhand/c/new', { title })).toEqual({
      name: 'Studio Nord',
      names: ['Studio Nord'],
    });
    expect(companyHere('https://jobs.example.com/o/deckhand', { title })).toBeUndefined();
  });

  it('is never from LinkedIn’s title, which can still be the last job’s', () => {
    const title = 'Deckhand | Studio Nord | LinkedIn';
    expect(
      companyHere('https://www.linkedin.com/jobs/view/4100000000/', { title }),
    ).toBeUndefined();
  });

  it('is only to find by its board’s name, where nothing writes its name', () => {
    expect(companyHere(LEVER, {})).toEqual({ names: ['harbour-ferries'] });
    expect(companyHere('https://example.com/careers/deckhand', {})).toBeUndefined();
    expect(companyHere('https://example.com/careers/deckhand', { posting: 'Pier Cafe' })).toEqual({
      name: 'Pier Cafe',
      names: ['Pier Cafe'],
    });
  });
});

describe('reading the company an application is for', () => {
  /** A reader over a made-up tracker and feed, and the posting names it was asked for. */
  const reader = (job: { company: string } | 'fails' | undefined, posting = 'Harbour Ferries') => {
    const asked: string[] = [];
    const read = companyReader({
      recordAt: (address) => Promise.resolve(address === LEVER ? { jobId: 'job-1' } : undefined),
      jobAt: () => (job === 'fails' ? Promise.reject(new Error('gone')) : Promise.resolve(job)),
      postingNamed: (address) => {
        asked.push(address);
        return Promise.resolve(posting);
      },
    });
    return { read, asked };
  };

  it('takes its job’s company, and reads no posting for it', async () => {
    const { read, asked } = reader({ company: 'Coastal Crossings' });
    expect(await read(LEVER)).toMatchObject({ name: 'Coastal Crossings' });
    expect(asked).toEqual([]);
  });

  it('takes its page’s title’s name where neither its job nor its posting gives one', async () => {
    const { read } = reader(undefined, '');
    expect(await read(LEVER, 'Deckhand at Harbour Ferries')).toMatchObject({
      name: 'Harbour Ferries',
    });
    expect(await read(LEVER)).toEqual({ names: ['harbour-ferries'] });
  });

  it('takes its posting’s name where its job names none, can’t be read, or isn’t known', async () => {
    for (const job of [{ company: ' ' }, 'fails', undefined] as const) {
      const { read, asked } = reader(job);
      expect(await read(LEVER)).toMatchObject({ name: 'Harbour Ferries' });
      expect(asked).toEqual([LEVER]);
    }
    const other = 'https://example.com/careers/deckhand';
    expect(await reader(undefined, 'Pier Cafe').read(other)).toEqual({
      name: 'Pier Cafe',
      names: ['Pier Cafe'],
    });
  });

  it('is none where nothing names it, and a read that fails is as one that finds nothing', async () => {
    const failing = companyReader({
      recordAt: () => Promise.reject(new Error('locked')),
      jobAt: () => Promise.resolve(undefined),
      postingNamed: () => Promise.reject(new Error('offline')),
    });
    expect(await failing('https://example.com/careers/deckhand')).toBeUndefined();
    expect(await failing(LEVER)).toEqual({ names: ['harbour-ferries'] });
  });
});

describe('the company words name as the one they’re for', () => {
  const company = {
    name: 'Harbour Ferries Ltd',
    names: ['Harbour Ferries Ltd', 'harbour-ferries'],
  };

  it('is marked as the words write it, the first time they name it', () => {
    expect(markedIn('Harbour-Ferries runs it. Harbour Ferries Ltd is…', company)).toBe(
      'Harbour-Ferries',
    );
    expect(markedIn('I grew up on Harbour Ferries Ltd’s night crossing.', company)).toBe(
      'Harbour Ferries Ltd',
    );
  });

  it('is none where they don’t name it, or the company isn’t known', () => {
    expect(markedIn('The tides, mostly.', company)).toBeNull();
    expect(markedIn('Harbour Ferries runs it.', undefined)).toBeNull();
  });
});

describe('kept words, for the company an application is for', () => {
  const coastal = { name: 'Coastal Crossings', names: ['Coastal Crossings', 'coastal-crossings'] };

  it('are as they are where they name no company, or this one however it’s written', () => {
    expect(wordsFor({ words: 'The tides, mostly.' }, coastal, [])).toBe('The tides, mostly.');
    expect(wordsFor({ words: 'The tides, mostly.' }, undefined, [])).toBe('The tides, mostly.');
    const own = { words: 'Coastal-Crossings Ltd runs it.', company: 'Coastal-Crossings Ltd' };
    expect(wordsFor(own, coastal, [])).toBe(own.words);
    expect(wordsFor(own, { names: ['coastal-crossings'] }, [])).toBe(own.words);
  });

  it('have this one’s name for the one they name, each time and however they write it', () => {
    const kept = {
      words: 'Harbour Ferries Ltd runs my crossing, and Harbour-Ferries’s crews taught me knots.',
      company: 'Harbour Ferries Ltd',
    };
    expect(wordsFor(kept, coastal, [])).toBe(
      'Coastal Crossings runs my crossing, and Coastal Crossings’s crews taught me knots.',
    );
  });

  it('are none where they name another company and this one’s name isn’t known', () => {
    const kept = { words: 'Harbour Ferries runs it.', company: 'Harbour Ferries' };
    expect(wordsFor(kept, { names: ['coastal-crossings'] }, [])).toBeUndefined();
    expect(wordsFor(kept, undefined, [])).toBeUndefined();
  });

  it('are none where the company they name is one they’ve worked at, as that may be their past', () => {
    const back = {
      words: 'Three years at Harbour Ferries Ltd, and back.',
      company: 'Harbour Ferries',
    };
    expect(wordsFor(back, coastal, ['Pier Cafe', 'Harbour-Ferries'])).toBeUndefined();
    const own = { words: 'Back to Coastal Crossings.', company: 'Coastal Crossings' };
    expect(wordsFor(own, coastal, ['Coastal Crossings'])).toBe(own.words);
  });
});
