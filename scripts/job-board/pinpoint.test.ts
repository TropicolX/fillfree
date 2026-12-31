import { describe, expect, it } from 'vitest';
import { pinpoint } from './pinpoint';

/* Made-up jobs, in the shape Pinpoint lists an employer's. */

const ID = '3f2a9c1e-0000-4000-8000-000000000001';
const at = (name: string, city = '', province = '') => ({ location: { name, city, province } });
const job = (over: object = {}) => ({
  id: '4401',
  path: `/en/postings/${ID}`,
  title: 'Harbour Pilot',
  ...at('Quay 4', 'Ystad', 'Skåne'),
  workplace_type: 'onsite',
  compensation_visible: true,
  compensation_currency: 'SEK',
  compensation_minimum: 400_000,
  compensation_maximum: 500_000,
  compensation_frequency: 'year',
  description: '<p>Bring ships in.</p>',
  key_responsibilities_header: 'What you’ll do:',
  key_responsibilities: '<ul><li>Steer</li></ul>',
  skills_knowledge_expertise_header: '',
  skills_knowledge_expertise: '<p>5 years at sea</p>',
  benefits_header: 'Benefits',
  benefits: '',
  ...over,
});
const HOST = 'northwind.pinpointhq.com';
const listed = (over?: object) => pinpoint.readPosting(job(over))?.listed;

describe('a list on Pinpoint', () => {
  const pagesIn = (...jobs: unknown[]) =>
    pinpoint.readList({ data: jobs })?.map(({ page }) => page);

  it('has each job by where its page is, with its posting', () => {
    expect(pinpoint.readList({ data: [job()] })).toEqual([
      { page: `en/postings/${ID}`, said: expect.any(String) as string, posting: job() },
    ]);
    const others = [`/postings/${ID}`, `/pt-BR/postings/${ID}`].map((path) => job({ path }));
    expect(pagesIn(...others)).toEqual([`postings/${ID}`, `pt-BR/postings/${ID}`]);
  });

  it('leaves out what has no page there', () => {
    const elsewhere = ['https://northwind.example/postings/1', '/en/postings/', '/a/b/postings/1'];
    expect(pagesIn(...elsewhere.map((path) => job({ path })), job({ path: null }), 7)).toEqual([]);
    expect(pinpoint.readList({ data: [] })).toEqual([]);
    expect(pinpoint.readList({ error: 'Not here' })).toBeUndefined();
  });

  it('says something else of a job once anything in it has changed', () => {
    const saidOf = (over?: object) => pinpoint.readList({ data: [job(over)] })?.[0]?.said;
    expect(saidOf()).toBe(saidOf());
    expect(saidOf({ benefits: '<p>Boots</p>' })).not.toBe(saidOf());
  });

  it('is on its employer’s host, whose front page says what it’s called', () => {
    expect(pinpoint.listAt(HOST, 1)).toBe(`https://${HOST}/postings.json`);
    expect(pinpoint.aboutAt?.(HOST)).toBe(`https://${HOST}/`);
    const titled = (title: string) => pinpoint.readAbout?.(`<head><title>${title}</title></head>`);
    expect(
      titled('Jobs at The Kelp &amp; Line - Ports | The Kelp &amp; Line - Ports Careers'),
    ).toEqual({ company: 'The Kelp & Line - Ports' });
    expect(titled('Jobs at  | Careers')).toEqual({ company: undefined });
    expect(titled('Sign in')).toEqual({ company: undefined });
  });
});

describe('a posting on Pinpoint', () => {
  it('says what the job is, where, and what it pays, with each of its parts', () => {
    expect(listed()).toEqual({
      title: 'Harbour Pilot',
      place: 'Ystad, Skåne',
      workplace: 'onsite',
      pay: { currency: 'SEK', min: 400_000, max: 500_000, per: 'year' },
      posting: [
        { markup: '<p>Bring ships in.</p>' },
        { markup: '<ul><li>Steer</li></ul>', under: ['What you’ll do'] },
        { markup: '<p>5 years at sea</p>' },
        { markup: '', under: ['Benefits'] },
      ],
    });
  });

  it.each([
    ['by its town, once', at('Main office', ' Ystad ', 'Ystad'), 'Ystad'],
    ['by its office’s name, with no town', at('Sweden'), 'Sweden'],
    ['by that where it’s remote, whichever town it’s under', at('Remote EU', 'Ystad'), 'Remote EU'],
    ['by that where its town is “Remote”', at('Sweden', 'Remote', 'Skåne'), 'Sweden'],
    ['nowhere, where it isn’t said', { location: null }, ''],
  ])('is %s', (_, over, place) => {
    expect(listed(over)?.place).toBe(place);
  });

  it('has no pay where its employer doesn’t show it', () => {
    expect(listed({ compensation_visible: false })).not.toHaveProperty('pay');
    expect(listed({ compensation_minimum: null, compensation_maximum: null })).not.toHaveProperty(
      'pay',
    );
  });

  it('is read without what’s missing from it', () => {
    const bare = { path: `/postings/${ID}`, title: 'Harbour Pilot', benefits: 7 };
    expect(pinpoint.readPosting(bare)?.listed).toEqual({ title: 'Harbour Pilot', place: '' });
    expect(listed({ title: ' ' })).toBeUndefined();
  });
});
