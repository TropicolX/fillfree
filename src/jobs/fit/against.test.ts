import { describe, expect, it } from 'vitest';
import { Profile, type ProfileInput } from '../../profiles/profile';
import { againstOf } from './against';

const read = (input: Partial<ProfileInput>, wants?: string) =>
  againstOf({
    profile: Profile.parse({ id: 'p', createdAt: 0, updatedAt: 0, name: 'Harbours', ...input }),
    ...(wants !== undefined && { wants }),
    now: new Date('2027-03-01'),
  });
const ROLE = {
  ...{ id: 'r', company: 'Northwind Freight', title: 'Purser', start: '2020-01', current: true },
};

describe('a profile as jobs are measured against it', () => {
  it('has the words of everything it says', () => {
    const { phrases } =
      read({
        headline: 'Harbour pilot',
        summary: 'Reads tide tables',
        experience: [
          { ...ROLE, summary: 'Ran the galley', highlights: ['Planned lifeboat drills'] },
        ],
        skills: [{ id: 's', name: 'Sonar' }],
        projects: [{ id: 'j', name: 'Buoy map', summary: 'Charts reefs', highlights: ['Drew it'] }],
        certifications: [{ id: 'c', name: 'Radar licence' }],
        education: [
          {
            ...{ id: 'e', institution: 'Harbour College', degree: 'BSc', field: 'Navigation' },
            highlights: ['Rowed in the regatta'],
          },
        ],
      }) ?? {};
    for (const said of [
      ...['harbour pilot', 'tide table', 'purser', 'galley', 'lifeboat drill', 'sonar', 'buoy'],
      ...['chart reef', 'drew', 'radar licence', 'bsc', 'navigation', 'regatta'],
    ]) {
      expect(phrases?.has(said), said).toBe(true);
    }
    // Not where they were, nor words that aren't beside each other.
    for (const other of ['northwind', 'college', 'pilot read', 'harbour table']) {
      expect(phrases?.has(other), other).toBe(false);
    }
  });

  it('has as many words together as a term can, a hyphen’s parts apart', () => {
    const { phrases } = read({ headline: 'Day-to-day quay-to-quay sailing' }) ?? {};
    expect(phrases?.has('day to day quay to quay')).toBe(true);
    expect(phrases?.has('day to day quay to quay sailing')).toBe(false);
  });

  it('needs a role, a skill, a headline or a summary', () => {
    expect(read({})).toBeUndefined();
    expect(read({}, 'Harbour pilot')).toBeUndefined();
    expect(read({ certifications: [{ id: 'c', name: 'Radar licence' }] })).toBeUndefined();
    for (const one of [
      { headline: 'Pilot' },
      { summary: 'Pilots ships' },
      { experience: [ROLE] },
      { skills: [{ id: 's', name: 'Sonar' }] },
    ]) {
      expect(read(one), JSON.stringify(one)).toBeDefined();
    }
  });
});
