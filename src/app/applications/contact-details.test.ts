import { describe, expect, it } from 'vitest';
import { callOf, contactOf, draftOf, NO_CONTACT, shownAddress } from './contact-details';

describe('a contact as it’s written', () => {
  it('keeps what’s written, trimmed, leaving out what’s empty', () => {
    expect(contactOf({ ...NO_CONTACT, name: '  Ada Okafor ', role: ' Recruiter ' })).toEqual({
      contact: { name: 'Ada Okafor', role: 'Recruiter' },
    });
  });

  it('gives a link written without its scheme https, as the record keeps only web pages', () => {
    expect(
      contactOf({
        name: 'Ada Okafor',
        role: '',
        email: 'ada@northwind.example',
        phone: '+44 20 7946 0000',
        link: 'linkedin.com/in/ada-okafor',
      }),
    ).toEqual({
      contact: {
        name: 'Ada Okafor',
        email: 'ada@northwind.example',
        phone: '+44 20 7946 0000',
        link: 'https://linkedin.com/in/ada-okafor',
      },
    });
  });

  it('says what’s wrong by field: no name, or an email or a link that isn’t one', () => {
    expect(contactOf({ ...NO_CONTACT, name: '  ', email: 'ada', link: 'my page' })).toEqual({
      errors: {
        name: 'Write their name.',
        email: 'Write an email address, like ada@example.com.',
        link: 'Write a web address, like example.com/ada.',
      },
    });
    expect(contactOf({ ...NO_CONTACT, name: 'Ada', link: 'javascript:alert(1).x' })).toEqual({
      errors: { link: 'Write a web address, like example.com/ada.' },
    });
  });

  it('fills its form from a kept contact, with what it doesn’t have empty', () => {
    expect(draftOf({ id: 'c1', name: 'Ada Okafor', email: 'ada@northwind.example' })).toEqual({
      ...NO_CONTACT,
      name: 'Ada Okafor',
      email: 'ada@northwind.example',
    });
  });
});

describe('a contact as it’s shown', () => {
  it('shows a page by its site and path, with no scheme, “www.”, closing slash or query but an id', () => {
    expect(shownAddress('https://www.linkedin.com/in/ada-okafor/')).toBe(
      'linkedin.com/in/ada-okafor',
    );
    expect(shownAddress('https://northwind.example/?from=mail')).toBe('northwind.example');
    expect(shownAddress('https://news.ycombinator.com/user?id=ada_o')).toBe(
      'news.ycombinator.com/user?id=ada_o',
    );
    expect(shownAddress('https://northwind.example/people?id=7&from=mail')).toBe(
      'northwind.example/people',
    );
    expect(shownAddress('https://example.com/people/%C5%81ukasz')).toBe(
      'example.com/people/Łukasz',
    );
  });

  it('calls a phone by its digits, keeping the plus it starts with, and none written in words', () => {
    expect(callOf(' +44 (20) 7946-0000')).toBe('tel:+442079460000');
    expect(callOf('020 7946 0000')).toBe('tel:02079460000');
    expect(callOf('ask at the desk')).toBeUndefined();
  });
});
