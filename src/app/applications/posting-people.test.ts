import { describe, expect, it } from 'vitest';
import type { Contact } from '../../tracker/record';
import { isShared, MOST_FOUND, notYetContacts, peopleIn, posterOn } from './posting-people';

describe('peopleIn', () => {
  it('takes the name a posting writes before an address', () => {
    expect(
      peopleIn([
        'Questions? Email Ama Mensah at ama.mensah@harbourline.com.',
        'Or reach out to Kofi at kofi@northwind.dev',
        'Hiring for the deck team: Esi Owusu (esi@brightwater.io)',
        'Nana Ama Boateng: nana@islandlines.com',
        'Yaw Darko - yaw@practicestudio.co.uk',
      ]),
    ).toEqual([
      { name: 'Ama Mensah', email: 'ama.mensah@harbourline.com' },
      { name: 'Kofi', email: 'kofi@northwind.dev' },
      { name: 'Esi Owusu', email: 'esi@brightwater.io' },
      { name: 'Nana Ama Boateng', email: 'nana@islandlines.com' },
      { name: 'Yaw Darko', email: 'yaw@practicestudio.co.uk' },
    ]);
  });

  it('names someone by their address where no name is written beside it', () => {
    expect(
      peopleIn([
        'Email me at ama@harbourline.com',
        'Hiring Manager: kofi@northwind.dev',
        'Remote, Full-time, esi@brightwater.io',
        'Senior Engineer: yaw@islandlines.com',
        'harbourline.com | Deck Officer | ONSITE | efua@harbourline.com',
      ]).map(({ name, email }) => [name, email]),
    ).toEqual([
      ['ama@harbourline.com', 'ama@harbourline.com'],
      ['kofi@northwind.dev', 'kofi@northwind.dev'],
      ['esi@brightwater.io', 'esi@brightwater.io'],
      ['yaw@islandlines.com', 'yaw@islandlines.com'],
      ['efua@harbourline.com', 'efua@harbourline.com'],
    ]);
  });

  it('reads an address written to keep robots off', () => {
    expect(
      peopleIn(['Write to ama [at] harbourline [dot] com, or kofi (at) northwind (dot) dev']),
    ).toEqual([
      { name: 'ama@harbourline.com', email: 'ama@harbourline.com' },
      { name: 'kofi@northwind.dev', email: 'kofi@northwind.dev' },
    ]);
  });

  it('leaves out shared inboxes, someone named twice, and an address a contact can’t keep', () => {
    expect(
      peopleIn([
        'Apply at jobs@harbourline.com or careers@harbourline.com.',
        'Need an adjustment? recruitingaccommodations@harbourline.com',
        'Ama Mensah, ama@harbourline.com',
        'Again: AMA@harbourline.com',
        'Broken: ama..mensah@harbourline.com',
      ]),
    ).toEqual([{ name: 'Ama Mensah', email: 'ama@harbourline.com' }]);
  });

  it('offers ten people at the most', () => {
    const lines = Array.from({ length: 12 }, (_, at) => `crew${String(at)}@harbourline.com`);
    expect(peopleIn(lines)).toHaveLength(MOST_FOUND);
  });

  it('finds no one in a posting with no addresses', () => {
    expect(peopleIn(['Deck Officer', 'You’ll keep the ferry running on time.'])).toEqual([]);
  });
});

describe('isShared', () => {
  it('tells a team’s inbox from a person’s by the words before the @', () => {
    const shared = [
      'jobs@harbourline.com',
      'talent-acquisition@harbourline.com',
      'hr.team@harbourline.com',
      'privacy@harbourline.com',
      'hello@harbourline.com',
      'people+deck@harbourline.com',
      'recruitingteam@harbourline.com',
    ];
    const personal = [
      'ama.mensah@harbourline.com',
      'kofi@harbourline.com',
      'e.owusu@harbourline.com',
    ];
    expect(shared.filter((address) => !isShared(address))).toEqual([]);
    expect(personal.filter(isShared)).toEqual([]);
  });
});

describe('posterOn', () => {
  it('keeps who posted a job on Hacker News with their profile', () => {
    expect(posterOn('ama_m')).toEqual({
      name: 'ama_m',
      role: 'Posted the job on Hacker News',
      link: 'https://news.ycombinator.com/user?id=ama_m',
    });
  });
});

describe('notYetContacts', () => {
  it('leaves out someone already a contact by their address or page, case aside', () => {
    const contacts: Contact[] = [
      { id: '1', name: 'Ama', email: 'Ama@Harbourline.com' },
      { id: '2', name: 'ama_m', link: 'https://news.ycombinator.com/user?id=ama_m' },
    ];
    const found = [
      { name: 'Ama Mensah', email: 'ama@harbourline.com' },
      posterOn('ama_m'),
      { name: 'Kofi', email: 'kofi@harbourline.com' },
    ];
    expect(notYetContacts(found, contacts)).toEqual([
      { name: 'Kofi', email: 'kofi@harbourline.com' },
    ]);
  });
});
