import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import {
  contactOf,
  dateOf,
  datesOf,
  phoneAddress,
  placeOf,
  shownAddress,
  webAddress,
} from './resume';

const profile = (fields: Partial<Profile> = {}): Profile =>
  Profile.parse({ id: 'p', createdAt: 0, updatedAt: 0, name: 'Pilotage roles', ...fields });

describe('a resume’s dates', () => {
  it('shows a month by its short name, and a year alone as it is', () => {
    expect(dateOf('2023-09')).toBe('Sep 2023');
    expect(dateOf('2019-12')).toBe('Dec 2019');
    expect(dateOf('2015')).toBe('2015');
    expect(dateOf(null)).toBe('');
  });

  it('shows when something ran, to the present while it still does', () => {
    expect(datesOf({ start: '2019-04', end: '2024-02' })).toBe('Apr 2019 \u2013 Feb 2024');
    expect(datesOf({ start: '2015', end: '2019' })).toBe('2015 \u2013 2019');
    expect(datesOf({ start: '2023-09', end: null, current: true })).toBe('Sep 2023 \u2013 Present');
    // One date where there's only one, or both are the same.
    expect(datesOf({ start: '2021', end: null })).toBe('2021');
    expect(datesOf({ start: null, end: '2018-06' })).toBe('Jun 2018');
    expect(datesOf({ start: '2023-04', end: '2023-04' })).toBe('Apr 2023');
    // Nothing for a role with no dates, still held or not.
    expect(datesOf({ start: null, end: null })).toBe('');
    expect(datesOf({ start: null, end: null, current: true })).toBe('');
  });
});

describe('a resume’s addresses', () => {
  it('opens an address on the web where it gives no scheme', () => {
    expect(webAddress('linkedin.com/in/linnea-haverkamp')).toBe(
      'https://linkedin.com/in/linnea-haverkamp',
    );
    expect(webAddress(' www.example.com:8080/charts ')).toBe('https://www.example.com:8080/charts');
    for (const address of ['http://example.com', 'mailto:pilot@example.com', 'tel:+4670']) {
      expect(webAddress(address)).toBe(address);
    }
  });

  it('shows an address without its scheme, "www." or a closing slash', () => {
    expect(shownAddress('https://www.linkedin.com/in/linnea-haverkamp/')).toBe(
      'linkedin.com/in/linnea-haverkamp',
    );
    expect(shownAddress('HTTP://example.com/charts')).toBe('example.com/charts');
    expect(shownAddress('github.com/lhaverkamp')).toBe('github.com/lhaverkamp');
  });

  it('calls a phone number by its digits, keeping a leading "+"', () => {
    expect(phoneAddress('+46 70 123 45 67')).toBe('tel:+46701234567');
    expect(phoneAddress('(040) 12-34-56')).toBe('tel:040123456');
    expect(phoneAddress('ask me')).toBeUndefined();
  });
});

describe('a resume’s contact line', () => {
  it('gives the place as the town, or the region without one, and the country', () => {
    const at = (location: Partial<Profile['contact']['location']>) =>
      placeOf(profile({ contact: { location } } as Partial<Profile>).contact.location);
    expect(at({ city: 'Ystad', region: 'Skåne', country: 'Sweden' })).toBe('Ystad, Sweden');
    expect(at({ region: 'Skåne', country: 'Sweden' })).toBe('Skåne, Sweden');
    expect(at({ city: 'Ystad' })).toBe('Ystad');
    expect(at({})).toBe('');
  });

  it('lists the email, the phone, the place and each link, each opening where it should', () => {
    const linnea = profile({
      contact: {
        fullName: 'Linnea Haverkamp',
        email: 'linnea.haverkamp@example.com',
        phone: '+46 70 123 45 67',
        location: { city: 'Ystad', region: '', country: 'Sweden', postalCode: '' },
      },
      links: [
        {
          id: 'l',
          kind: 'linkedin',
          label: '',
          url: 'https://www.linkedin.com/in/linnea-haverkamp',
        },
        { id: 'g', kind: 'github', label: 'Code', url: 'github.com/lhaverkamp' },
      ],
    });
    expect(contactOf(linnea)).toEqual([
      { text: 'linnea.haverkamp@example.com', link: 'mailto:linnea.haverkamp@example.com' },
      { text: '+46 70 123 45 67', link: 'tel:+46701234567' },
      { text: 'Ystad, Sweden' },
      {
        text: 'linkedin.com/in/linnea-haverkamp',
        link: 'https://www.linkedin.com/in/linnea-haverkamp',
      },
      { text: 'github.com/lhaverkamp', link: 'https://github.com/lhaverkamp' },
    ]);
    // A phone with too few digits to call is shown, unlinked; an empty profile has no line.
    const unreachable = profile({ contact: { phone: 'ask me' } } as Partial<Profile>);
    expect(contactOf(unreachable)).toEqual([{ text: 'ask me' }]);
    expect(contactOf(profile())).toEqual([]);
  });
});
