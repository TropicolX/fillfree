import { describe, expect, it } from 'vitest';
import { jobNamed, jobOfTitle } from './job-named';

describe('the job a page is for, from its title', () => {
  it('takes off a board’s “Job Application for” and the company after “at”', () => {
    expect(
      jobNamed('Job Application for Harbour Pilot at Practice Studio', ['Practice Studio']),
    ).toBe('Harbour Pilot');
  });

  it('takes off the company at either end, whatever joins it', () => {
    expect(jobNamed('Northwind Freight - Deck Officer', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Deck Officer @ Northwind Freight', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Deck Officer | Northwind Freight', ['Northwind Freight'])).toBe(
      'Deck Officer',
    );
    expect(jobNamed('Northwind Freight: Deck Officer', ['Northwind Freight'])).toBe('Deck Officer');
    expect(jobNamed('Deck Officer – Northwind Freight', ['northwind freight'])).toBe(
      'Deck Officer',
    );
  });

  it('takes off the company by any name it’s known by, its “Ltd” or its board’s hyphen aside', () => {
    expect(jobNamed('Harbour Ferries - Deckhand', ['Harbour Ferries Ltd'])).toBe('Deckhand');
    expect(jobNamed('Deckhand at Harbour Ferries, Inc.', ['harbour-ferries'])).toBe('Deckhand');
    expect(jobNamed('Northwind: Deckhand', ['Northwind Freight', 'northwind'])).toBe('Deckhand');
    expect(jobNamed('Deckhand - Smith-Jones', ['Smith-Jones'])).toBe('Deckhand');
  });

  it('with no company known, takes off only the board’s words before the job', () => {
    expect(jobNamed('Job Application for Harbour Pilot at Practice Studio')).toBe(
      'Harbour Pilot at Practice Studio',
    );
    expect(jobNamed('Application: Deck Officer')).toBe('Deck Officer');
  });

  it('leaves a job that only starts with the word “application”, or names its company in it', () => {
    expect(jobNamed('Application Engineer', ['Practice Studio'])).toBe('Application Engineer');
    expect(jobNamed('Applications Developer')).toBe('Applications Developer');
    expect(jobNamed('Practice Studio Liaison', ['Practice Studio'])).toBe(
      'Practice Studio Liaison',
    );
  });

  it('takes off no other company that only looks alike', () => {
    expect(jobNamed('Deck Officer at Smith & Co. (UK)', ['Smith & Co. (UK)'])).toBe('Deck Officer');
    expect(jobNamed('Deck Officer at SmithXCoX', ['Smith.Co.'])).toBe('Deck Officer at SmithXCoX');
  });

  it('keeps the title whole where taking anything off would leave nothing', () => {
    expect(jobNamed('Practice Studio', ['Practice Studio'])).toBe('Practice Studio');
    expect(jobNamed('  Job Application for  ')).toBe('Job Application for');
    expect(jobNamed('')).toBe('');
  });
});

describe('the job and company an application is kept under, from its page’s title', () => {
  const GREENHOUSE = 'https://job-boards.greenhouse.io/practicestudio/jobs/4417702';
  const ASHBY = 'https://jobs.ashbyhq.com/practice-studio/0c7e4a19-8b2d-4f6e-a1c3-9d5b7e2f4a60';
  const LEVER = 'https://jobs.lever.co/practice/5d2e8f40-aa13-4b6e-9c3f-0e7d1b2a4c58/apply';

  it('are told apart as each board writes them', () => {
    const job = { title: 'Harbour Pilot, New Grad (2027)', company: 'Practice Studio' };

    expect(
      jobOfTitle(
        'Job Application for Harbour Pilot, New Grad (2027) at Practice Studio',
        GREENHOUSE,
      ),
    ).toEqual(job);
    expect(jobOfTitle('Harbour Pilot, New Grad (2027) @ Practice Studio', ASHBY)).toEqual(job);
    expect(jobOfTitle('Practice - Harbour Pilot', LEVER)).toEqual({
      title: 'Harbour Pilot',
      company: 'Practice',
    });
  });

  it('are where a board always has them, though its address names the company another way', () => {
    // The last "at" and "@" are the board's: a job's own come before.
    expect(
      jobOfTitle(
        'Job Application for Officer at Sea, Night Watch at Brightwater',
        'https://boards.greenhouse.io/bwtr/jobs/4417702',
      ),
    ).toEqual({ title: 'Officer at Sea, Night Watch', company: 'Brightwater' });
    expect(jobOfTitle('Officer @ Sea @ Brightwater', ASHBY)).toEqual({
      title: 'Officer @ Sea',
      company: 'Brightwater',
    });
    // Another board's titles have no one way, so only the board's own company is taken off.
    expect(jobOfTitle('Officer at Sea', LEVER)).toEqual({ title: 'Officer at Sea' });
  });

  it('are LinkedIn’s, without its name or how many messages wait', () => {
    const address = 'https://www.linkedin.com/jobs/view/4100000000/';
    const job = { title: 'Harbour Pilot', company: 'Practice Studio' };

    expect(jobOfTitle('Harbour Pilot | Practice Studio | LinkedIn', address)).toEqual(job);
    expect(jobOfTitle('(2) Harbour Pilot | Practice Studio | LinkedIn', address)).toEqual(job);
    expect(jobOfTitle('Harbour Pilot | LinkedIn', address)).toEqual({ title: 'Harbour Pilot' });
  });

  it('are the title as it is on any other page, and where it names no job', () => {
    const away = 'https://careers.practice-studio.example/jobs/7';
    expect(jobOfTitle(' Harbour Pilot at Practice Studio ', away)).toEqual({
      title: 'Harbour Pilot at Practice Studio',
    });
    expect(jobOfTitle('Harbour Pilot', GREENHOUSE)).toEqual({ title: 'Harbour Pilot' });
    expect(jobOfTitle('Practice Studio', GREENHOUSE)).toEqual({ title: 'Practice Studio' });
    expect(jobOfTitle('', GREENHOUSE)).toEqual({ title: '' });
  });
});
