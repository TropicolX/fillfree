import { describe, expect, it } from 'vitest';
import { jobNamed } from './job-named';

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
