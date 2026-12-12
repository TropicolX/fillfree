import { describe, expect, it } from 'vitest';
import { linkedInJobAddress, payShown } from './linkedin-job';

const OWN = 'https://www.linkedin.com/jobs/view/4100000000/';

describe('a LinkedIn job’s own page', () => {
  it.each([
    ['its own page', 'https://www.linkedin.com/jobs/view/4100000000/'],
    ['its own page without the last slash', 'https://www.linkedin.com/jobs/view/4100000000'],
    [
      'its own page by its name and number',
      'https://www.linkedin.com/jobs/view/harbour-pilot-at-practice-studio-4100000000/',
    ],
    [
      'a search with it open',
      'https://www.linkedin.com/jobs/search/?currentJobId=4100000000&keywords=pilot',
    ],
    [
      'a list with it open',
      'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4100000000',
    ],
    ['its own page without “www”', 'https://linkedin.com/jobs/view/4100000000/?refId=abc'],
  ])('is the same from %s', (_, address) => {
    expect(linkedInJobAddress(address)).toBe(OWN);
  });

  it.each([
    ['a page with no job open', 'https://www.linkedin.com/jobs/search/?keywords=pilot'],
    ['the feed', 'https://www.linkedin.com/feed/'],
    ['a job’s number that isn’t one', 'https://www.linkedin.com/jobs/search/?currentJobId=abc'],
    ['another site', 'https://jobs.lever.co/practice-studio/4100000000'],
    ['a site named like it', 'https://www.linkedin.com.example/jobs/view/4100000000/'],
    ['plain http', 'http://www.linkedin.com/jobs/view/4100000000/'],
    ['words that aren’t an address', 'jobs/view/4100000000'],
  ])('is none for %s', (_, address) => {
    expect(linkedInJobAddress(address)).toBeUndefined();
  });
});

describe('pay as LinkedIn shows it', () => {
  it.each([
    ['$120K/yr - $150K/yr', { currency: 'USD', min: 120_000, max: 150_000, per: 'year' }],
    ['CA$90K/yr – CA$110K/yr', { currency: 'CAD', min: 90_000, max: 110_000, per: 'year' }],
    ['€60,000/yr - €70,000/yr', { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' }],
    ['$92.5K/yr', { currency: 'USD', min: 92_500, per: 'year' }],
    ['£45/hr', { currency: 'GBP', min: 45, per: 'hour' }],
    ['A$9K/mo', { currency: 'AUD', min: 9000, per: 'month' }],
  ])('reads “%s”', (words, pay) => {
    expect(payShown(words)).toEqual(pay);
  });

  it.each([
    ['in two currencies', '$120K/yr - €150K/yr'],
    ['for two spans', '$50/hr - $100K/yr'],
    ['backwards', '$150K/yr - $120K/yr'],
    ['with no currency', '120K/yr'],
    ['with more words', '$120K/yr plus bonus'],
    ['that isn’t pay', 'Full-time'],
  ])('is none %s', (_, words) => {
    expect(payShown(words)).toBeUndefined();
  });
});
