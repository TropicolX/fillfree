import { describe, expect, it } from 'vitest';
import { gem } from './gem';

/* Made-up jobs, in the shape Gem lists an employer's. */

const at = (name: string) => ({ location: { name } });
const job = (over: object = {}) => ({
  id: 'am9i-1',
  absolute_url: 'https://jobs.gem.com/northwind-com/am9i-1',
  title: 'Harbour Pilot',
  content: '<p>5 years at sea</p>',
  ...at('Ystad, Sweden'),
  offices: [{ id: 'bG9j', name: 'The harbour', ...at('Ystad, Sweden') }],
  location_type: 'in_office',
  first_published_at: '2027-02-10T09:00:00.000Z',
  updated_at: '2027-02-12T09:00:00.000Z',
  ...over,
});
const SITE = 'jobs.gem.com/northwind-com';
const listed = (over?: object) => gem.readPosting(job(over))?.listed;

describe('a list on Gem', () => {
  it('has each job by where its page is, with its posting, and leaves out what isn’t one', () => {
    const elsewhere = job({ absolute_url: 'https://northwind.example/jobs/2' });
    expect(gem.readList([job(), elsewhere, job({ updated_at: undefined }), 'nothing'])).toEqual([
      { page: 'northwind-com/am9i-1', said: '2027-02-12T09:00:00.000Z', posting: job() },
    ]);
    expect(gem.readList([])).toEqual([]);
    expect(gem.readList({ error: 'Not here' })).toBeUndefined();
  });

  it('is asked for by the employer’s name in its page’s address', () => {
    expect(gem.listAt(SITE, 1)).toBe('https://api.gem.com/job_board/v0/northwind-com/job_posts/');
    expect(gem.aboutAt?.(SITE)).toBe('https://jobs.gem.com/northwind-com');
  });
});

describe('a posting on Gem', () => {
  it('says what the job is, where and when it was posted', () => {
    expect(listed()).toEqual({
      title: 'Harbour Pilot',
      place: 'Ystad, Sweden',
      postedAt: Date.parse('2027-02-10T09:00:00Z'),
      workplace: 'onsite',
      posting: [{ markup: '<p>5 years at sea</p>' }],
    });
  });

  it('has every place the job is at', () => {
    const offices = [at('Ystad, Sweden'), at('Haarlem, Netherlands'), { location: null }];
    expect(listed({ offices })).toMatchObject({
      place: 'Ystad, Sweden',
      places: ['Ystad, Sweden', 'Haarlem, Netherlands'],
    });
  });

  it.each([
    ['remote', 'remote'],
    ['hybrid', 'hybrid'],
    ['afloat', undefined],
  ])('has the way of working, where it’s one that’s known: %s', (said, workplace) => {
    expect(listed({ location_type: said })?.workplace).toBe(workplace);
  });

  it('is read without what’s missing from it', () => {
    const bare = { location: null, offices: null, content: null, first_published_at: null };
    expect(listed({ ...bare, location_type: null })).toEqual({ title: 'Harbour Pilot', place: '' });
    expect(listed({ title: ' ' })).toBeUndefined();
  });

  it('is none where it’s one a new board comes with', () => {
    expect(listed({ content: '<p>***DEMO JOB POST***</p>' })).toBeUndefined();
  });
});

describe('what an employer on Gem is called', () => {
  it('is in its page’s title', () => {
    const page = (title: string) => `<html><head><title>${title}</title></head></html>`;
    expect(gem.readAbout?.(page('Northwind Freight Careers'))).toEqual({
      company: 'Northwind Freight',
    });
    expect(gem.readAbout?.(page('Careers'))).toEqual({});
    expect(gem.readAbout?.({})).toEqual({});
  });
});

describe('an employer’s name in an address on Gem', () => {
  it.each([
    'careers',
    'oats-testing',
    'gem-harbour',
    'northwind-gem',
    'northwind-gem-com',
    'northwind-sandbox',
    'sandbox-northwind-com',
    'northwind-ats',
    'northwind-ats-1',
    'northwind-gemats',
    'northwind-buffer2',
  ])('is nobody’s where it’s “%s”', (name) => {
    expect(gem.nobodys?.test(name)).toBe(true);
  });

  it.each(['gem', 'gemstone-tides', 'harbour-management', 'boats2seats', 'northwind-testing'])(
    'is an employer’s where it’s “%s”',
    (name) => {
      expect(gem.nobodys?.test(name)).toBe(false);
    },
  );
});
