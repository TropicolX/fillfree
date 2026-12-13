import { describe, expect, it } from 'vitest';
import { peopleSearches } from './people-search';

describe('the searches for the people who hire at a company', () => {
  it('opens LinkedIn’s people search for its recruiters', () => {
    const { linkedin } = peopleSearches(' Island  Lines ');
    const address = new URL(linkedin);
    expect(address.origin + address.pathname).toBe(
      'https://www.linkedin.com/search/results/people/',
    );
    expect(address.searchParams.get('keywords')).toBe('Island Lines recruiter');
  });

  it('opens LinkedIn’s profiles through Google, the company as one phrase with who hires', () => {
    const { google } = peopleSearches('The "Harbour" Line');
    const address = new URL(google);
    expect(address.origin + address.pathname).toBe('https://www.google.com/search');
    expect(address.searchParams.get('q')).toBe(
      'site:linkedin.com/in "The Harbour Line" (recruiter OR "talent acquisition" OR "hiring manager")',
    );
  });
});
