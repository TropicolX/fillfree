import { describe, expect, it } from 'vitest';
import { bamboohr } from './bamboohr';

/* Made-up jobs, in the shape an employer's careers page on BambooHR is given them. */

const NOWHERE = { city: null, state: null };
const NOWHERE_FROM = { country: null, state: null, province: null, city: null };
const inList = (id: string, over: object = {}) => ({
  id,
  jobOpeningName: 'Harbour Pilot',
  departmentLabel: 'Harbour',
  employmentStatusLabel: 'Full-Time',
  location: { city: 'Ystad', state: 'Skåne' },
  atsLocation: NOWHERE_FROM,
  isRemote: null,
  locationType: '0',
  ...over,
});
const list = (...result: unknown[]) => ({ meta: { totalCount: result.length }, result });
const posting = (over: object = {}) => ({
  meta: {},
  result: {
    jobOpening: {
      ...inList('65'),
      jobOpeningStatus: 'Open',
      location: { city: 'Ystad', state: 'Skåne', postalCode: '271 39', addressCountry: 'Sweden' },
      description: '<p>5 years at sea</p>',
      compensation: null,
      datePosted: '2027-02-10',
      ...over,
    },
    formFields: {},
  },
});

describe('a list on BambooHR', () => {
  it('has each job by where its page is, and leaves out what isn’t one', () => {
    const listed = bamboohr.readList(
      list(inList('65'), inList('66', { jobOpeningName: ' ' }), inList('../7'), 'nothing'),
    );
    expect(listed?.map(({ page }) => page)).toEqual(['careers/65']);
    expect(bamboohr.readList(list())).toEqual([]);
    expect(bamboohr.readList({ error: 'Not here' })).toBeUndefined();
  });

  it('says something else of a job once its title, place or way of working is another', () => {
    const says = (over: object) => bamboohr.readList(list(inList('65', over)))?.[0]?.said;
    const same = says({ departmentLabel: 'Fleet' });
    expect(same).toBe(says({}));
    for (const over of [
      { jobOpeningName: 'Night Pilot' },
      { location: { city: 'Haarlem', state: null } },
      { locationType: '2' },
    ]) {
      expect(says(over)).not.toBe(same);
    }
  });
});

describe('a posting on BambooHR', () => {
  it('gives its job, with where, when and what it says', () => {
    expect(bamboohr.readPosting(posting())?.listed).toEqual({
      title: 'Harbour Pilot',
      place: 'Ystad, Sweden',
      countries: ['SE'],
      postedAt: Date.parse('2027-02-10'),
      workplace: 'onsite',
      posting: [{ markup: '<p>5 years at sea</p>' }],
    });
  });

  it.each([
    ['a state', { city: 'Portland', state: 'Oregon', addressCountry: 'United States' }, 'US'],
    ['a town by its state', { city: null, state: 'Skåne', addressCountry: 'Sweden' }, 'SE'],
  ])('says %s where it tells one place from another', (_, location, country) => {
    const read = bamboohr.readPosting(posting({ location }))?.listed;
    expect(read?.place).toBe(
      [location.city, location.state, location.addressCountry].filter(Boolean).join(', '),
    );
    expect(read?.countries).toEqual([country]);
  });

  it('is where a remote one can be done from', () => {
    const atsLocation = { country: 'Canada', state: null, province: 'Ontario', city: 'Toronto' };
    const remote = { location: NOWHERE, atsLocation, locationType: '1' };
    expect(bamboohr.readPosting(posting(remote))?.listed).toMatchObject({
      place: 'Toronto, Ontario, Canada',
      countries: ['CA'],
      workplace: 'remote',
    });
  });

  it('names no country where its employer doesn’t, nor a way of working it doesn’t know', () => {
    const read = bamboohr.readPosting(
      posting({ location: { city: 'Ystad' }, locationType: '7' }),
    )?.listed;
    expect(read).toMatchObject({ place: 'Ystad' });
    expect(read).not.toHaveProperty('countries');
    expect(read).not.toHaveProperty('workplace');
  });

  it('gives none for one that’s closed, or in another shape', () => {
    expect(bamboohr.readPosting(posting({ jobOpeningStatus: 'Filled' }))).toBeUndefined();
    expect(bamboohr.readPosting({ result: {} })).toBeUndefined();
  });
});

it('says what an employer on BambooHR is called', () => {
  expect(bamboohr.readAbout?.({ result: { name: 'Northwind Freight', id: '7' } })).toEqual({
    company: 'Northwind Freight',
  });
  expect(bamboohr.readAbout?.({ result: { name: '' } })).toEqual({});
  expect(bamboohr.readAbout?.('<html>')).toEqual({});
});
