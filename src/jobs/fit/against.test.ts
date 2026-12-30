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

  it('takes a headline for a title, and for one each side of an “and”, an “or” or an “&”', () => {
    for (const headline of [
      'Harbour pilot and night cook',
      'Harbour pilot OR night cook',
      'Harbour pilot & night cook',
    ]) {
      expect(read({ headline })?.compared.said).toEqual([
        ['harbour', 'pilot', 'night', 'cook'],
        ['harbour', 'pilot'],
        ['night', 'cook'],
      ]);
    }
  });

  it('takes a headline that says no kind of work for the kinds their roles are', () => {
    const experience = [{ ...ROLE, title: 'Rope engineer' }];
    const { titleIn } = read({ experience, headline: 'Tides' }) ?? {};
    const likes = (...words: string[]) => titleIn?.(words).map(({ like }) => like);
    expect(likes('tide', 'engineer')).toEqual([0.2, 1, 0]);
    expect(likes('tide', 'manager')).toEqual([0, 0.4, 0]);
  });

  it('says how alike a job’s title is to each of theirs, and how many of its words each has', () => {
    const { titles, titleIn } =
      read(
        {
          experience: [{ ...ROLE, title: 'Night Purser, Ystad' }],
          headline: 'Harbour pilot | Tide analyst',
          skills: ['Sonar', 'Route planning', '•'].map((name) => ({ id: name, name })),
        },
        'Fleet planner or tide engineer',
      ) ?? {};
    expect(titles?.map(({ from }) => from)).toEqual(['role', 'headline', 'wants']);
    const said = (...words: string[]) =>
      titleIn?.(words).map(({ like, has }) => [Math.round(like * 100) / 100, has]);
    // Each part of a headline, and of what they want next, is a title of its own.
    expect(said('tide', 'analyst')).toEqual([
      [0, 0],
      [1, 2],
      [0.4, 1],
    ]);
    expect(said('harbour', 'tide', 'engineer')).toEqual([
      [0, 0],
      // "Harbour pilot" says no kind of work, so it's of any they do, and an engineer's is one.
      [0.5, 2],
      [0.67, 2],
    ]);
    // Not where they were a purser, which is only after the comma.
    expect(said('ystad')).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    // Of one word, a skill of theirs is something of what a job is in. One that's all marks is none.
    expect(said('sonar', 'engineer')?.[2]).toEqual([0.6, 1]);
    expect(said('route', 'engineer')?.[2]).toEqual([0.2, 1]);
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
