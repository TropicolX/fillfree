import { describe, expect, it } from 'vitest';
import { Profile, type ProfileInput } from '../profiles/profile';
import { profileValue } from './profile-values';

/* A made-up person, as a resume profile. */

const profileOf = (more: Partial<ProfileInput> = {}): Profile =>
  Profile.parse({
    id: 'p1',
    createdAt: 1,
    updatedAt: 1,
    name: 'Fleet planning',
    contact: {
      fullName: 'Linnea Haverkamp',
      email: 'linnea.h@example.com',
      phone: '+46 70 123 45 67',
      location: { city: 'Ystad', region: 'Skåne', country: 'Sweden', postalCode: '271 39' },
    },
    links: [
      { id: 'l1', kind: 'linkedin', url: 'https://www.linkedin.com/in/linnea-example' },
      { id: 'l2', kind: 'github', url: 'https://github.com/linnea-example' },
      { id: 'l3', kind: 'portfolio', url: 'https://linnea.example' },
    ],
    experience: [
      {
        id: 'x1',
        company: 'Northwind Freight',
        title: 'Route Clerk',
        start: '2017',
        end: '2021-02',
      },
      {
        id: 'x2',
        company: 'Brightwater Haulage',
        title: 'Fleet Planner',
        start: '2021-03',
        current: true,
      },
    ],
    education: [
      {
        id: 'e1',
        institution: 'Ystad Nautical College',
        degree: 'Diploma',
        field: 'Hydrology',
        end: '2014',
      },
      {
        id: 'e2',
        institution: 'Kalmar Maritime Academy',
        degree: 'Licentiate',
        field: 'Cartography',
        start: '2014',
        end: '2017-06',
      },
    ],
    ...more,
  });

const contactOf = (fullName: string) => ({ contact: { fullName } });

describe('what the profile fills, with no model', () => {
  it('fills a name, a way to reach them and where they live, sure', () => {
    const profile = profileOf();
    expect(profileValue('full-name', profile)).toEqual({ value: 'Linnea Haverkamp', sure: true });
    expect(profileValue('first-name', profile)).toEqual({ value: 'Linnea', sure: true });
    expect(profileValue('last-name', profile)).toEqual({ value: 'Haverkamp', sure: true });
    expect(profileValue('email', profile)).toEqual({ value: 'linnea.h@example.com', sure: true });
    expect(profileValue('phone', profile)).toEqual({ value: '+46 70 123 45 67', sure: true });
    expect(profileValue('city', profile)?.value).toBe('Ystad');
    expect(profileValue('region', profile)?.value).toBe('Skåne');
    expect(profileValue('country', profile)?.value).toBe('Sweden');
    expect(profileValue('postal-code', profile)?.value).toBe('271 39');
  });

  it('takes the country a state is in where the profile names none, unless the phone says otherwise', () => {
    const at = (region: string, phone: string) =>
      profileValue(
        'country',
        profileOf({ contact: { fullName: 'Linnea Haverkamp', phone, location: { region } } }),
      );

    // As onboarding reads it for where they can work: "Portland, OR" is in the United States.
    expect(at('OR', '+1 555 0100 200')).toEqual({ value: 'United States', sure: true });
    expect(at('New South Wales', '')).toEqual({ value: 'Australia', sure: true });
    // A state in two countries, or a phone in another one, says no country.
    expect(at('WA', '')).toBeUndefined();
    expect(at('OR', '+46 70 123 45 67')).toBeUndefined();
    expect(at('', '+1 555 0100 200')).toBeUndefined();
  });

  it('takes the phone’s calling code as its number writes it, with the country it’s for', () => {
    const at = (phone: string, location: { region?: string; country?: string } = {}) =>
      profileValue(
        'phone-code',
        profileOf({ contact: { fullName: 'Linnea Haverkamp', phone, location } }),
      );

    expect(at('+46 70 123 45 67', { country: 'Sweden' })).toEqual({
      value: '+46',
      sure: true,
      dialFor: 'Sweden',
    });
    // The country "OR" is in, with a +1 phone.
    expect(at('+1 555 0100 200', { region: 'OR' })).toMatchObject({
      value: '+1',
      dialFor: 'United States',
    });
    expect(at('(+47) 912 34 567')).toEqual({ value: '+47', sure: true });
    // No code, or one that runs into the number, says none.
    expect(at('070 123 45 67')).toBeUndefined();
    expect(at('+15550100200')).toBeUndefined();
  });

  it('answers a place asked in one line with the city, the region and the country it has', () => {
    const at = (location: { city?: string; region?: string; country?: string }) =>
      profileValue('location', profileOf({ contact: { fullName: 'Linnea Haverkamp', location } }));

    // The line, and its parts as the profile holds them, for a list of a site's own places.
    expect(profileValue('location', profileOf())).toEqual({
      value: 'Ystad, Skåne, Sweden',
      sure: true,
      place: { city: 'Ystad', region: 'Skåne', country: 'Sweden' },
    });
    expect(at({ city: 'Ystad', country: 'Sweden' })).toEqual({
      value: 'Ystad, Sweden',
      sure: true,
      place: { city: 'Ystad', region: '', country: 'Sweden' },
    });
    // A city in a region of its own name is said once.
    expect(at({ city: 'Malmö', region: 'malmö', country: 'Sweden' })?.value).toBe('Malmö, Sweden');
    // With no city it's where they are only roughly, so it's theirs to check.
    expect(at({ region: 'Skåne', country: 'Sweden' })).toEqual({
      value: 'Skåne, Sweden',
      sure: false,
      place: { city: '', region: 'Skåne', country: 'Sweden' },
    });
    expect(at({})).toBeUndefined();
  });

  it('splits a longer name, from a surname’s first word, and isn’t sure of it', () => {
    const split = (fullName: string) => {
      const profile = profileOf(contactOf(fullName));
      return [profileValue('first-name', profile), profileValue('last-name', profile)];
    };
    expect(split('Ines van der Brugge')).toEqual([
      { value: 'Ines', sure: false },
      { value: 'van der Brugge', sure: false },
    ]);
    expect(split('Ana Lucia da Rocha')).toEqual([
      { value: 'Ana Lucia', sure: false },
      { value: 'da Rocha', sure: false },
    ]);
    // A middle name and a second surname look the same.
    expect(split('Mary Ann Holt')).toEqual([
      { value: 'Mary', sure: false },
      { value: 'Ann Holt', sure: false },
    ]);
    expect(split('Teodor')).toEqual([{ value: 'Teodor', sure: true }, undefined]);
    expect(split('')).toEqual([undefined, undefined]);
  });

  it('fills a link of its kind, and offers the other kind of site unsure', () => {
    const profile = profileOf();
    expect(profileValue('linkedin', profile)?.value).toBe(
      'https://www.linkedin.com/in/linnea-example',
    );
    expect(profileValue('github', profile)?.value).toBe('https://github.com/linnea-example');
    expect(profileValue('portfolio', profile)).toEqual({
      value: 'https://linnea.example',
      sure: true,
    });
    expect(profileValue('website', profile)).toEqual({
      value: 'https://linnea.example',
      sure: false,
    });
    expect(profileValue('linkedin', profileOf({ links: [] }))).toBeUndefined();
  });

  it('fills the current role only, never the last one when none is current', () => {
    expect(profileValue('current-company', profileOf())?.value).toBe('Brightwater Haulage');
    expect(profileValue('current-title', profileOf())?.value).toBe('Fleet Planner');
    const between = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
      ],
    });
    expect(profileValue('current-company', between)).toBeUndefined();
    expect(profileValue('current-title', between)).toBeUndefined();

    // Two roles at once: the first is offered, but which one a form means is the person's to say.
    const two = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Brightwater Haulage',
          title: 'Fleet Planner',
          start: '2021',
          current: true,
        },
        { id: 'x2', company: 'Harbour Night School', title: 'Tutor', start: '2023', current: true },
      ],
    });
    expect(profileValue('current-company', two)).toEqual({
      value: 'Brightwater Haulage',
      sure: false,
    });
    expect(profileValue('current-title', two)).toEqual({ value: 'Fleet Planner', sure: false });
  });

  it('fills the most recent role: the current one, or else the one left last', () => {
    expect(profileValue('latest-company', profileOf())).toEqual({
      value: 'Brightwater Haulage',
      sure: true,
    });
    const left = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
        { id: 'x2', company: 'Harbour Ferries', title: 'Deckhand', start: '2014', end: '2016' },
      ],
    });
    expect(profileValue('latest-company', left)).toEqual({
      value: 'Northwind Freight',
      sure: true,
    });
    expect(profileValue('latest-title', left)).toEqual({ value: 'Route Clerk', sure: true });
    // Two left the same month: which one a form means is the person's to say.
    const tied = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
        { id: 'x2', company: 'Harbour Night School', title: 'Tutor', start: '2019', end: '2021' },
      ],
    });
    expect(profileValue('latest-company', tied)?.sure).toBe(false);
    // A year alone may be any month of it, and a job with no end may have ended last.
    const yearAlone = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
        { id: 'x2', company: 'Harbour Ferries', title: 'Deckhand', start: '2020', end: '2021-04' },
      ],
    });
    expect(profileValue('latest-company', yearAlone)?.sure).toBe(false);
    const noEnd = profileOf({
      experience: [
        {
          id: 'x1',
          company: 'Northwind Freight',
          title: 'Route Clerk',
          start: '2017',
          end: '2021',
        },
        { id: 'x2', company: 'Harbour Ferries', title: 'Deckhand', start: '2016' },
      ],
    });
    expect(profileValue('latest-company', noEnd)?.sure).toBe(false);
    expect(profileValue('latest-company', profileOf({ experience: [] }))).toBeUndefined();
  });

  it('fills the latest education, sure only when it is the only one', () => {
    const profile = profileOf();
    expect(profileValue('school', profile)).toEqual({
      value: 'Kalmar Maritime Academy',
      sure: false,
    });
    expect(profileValue('degree', profile)?.value).toBe('Licentiate');
    expect(profileValue('field-of-study', profile)?.value).toBe('Cartography');
    expect(profileValue('graduation-date', profile)?.value).toBe('2017-06');

    const one = profileOf({
      education: [
        { id: 'e1', institution: 'Ystad Nautical College', degree: 'Diploma', end: '2014' },
      ],
    });
    expect(profileValue('school', one)).toEqual({ value: 'Ystad Nautical College', sure: true });
    // A part the profile leaves empty is nothing to fill.
    expect(profileValue('field-of-study', one)).toBeUndefined();
  });

  it('fills nothing the profile doesn’t hold: a street address, files, an empty field', () => {
    const profile = profileOf();
    expect(profileValue('address', profile)).toBeUndefined();
    expect(profileValue('resume', profile)).toBeUndefined();
    expect(profileValue('cover-letter', profile)).toBeUndefined();
    expect(profileValue('email', profileOf({ contact: { fullName: 'Teodor' } }))).toBeUndefined();
  });
});
