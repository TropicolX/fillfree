import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { boardFor } from './job-board';

const profile = (headline: string, title?: string, country = '') =>
  Profile.parse({
    id: 'p',
    createdAt: 0,
    updatedAt: 0,
    name: 'Mine',
    headline,
    contact: { location: { country } },
    experience: title === undefined ? [] : [{ id: 'e', company: 'Harbour Ferries', title }],
  });

describe('who the job board is for', () => {
  it.each([
    ['whose headline says so', profile('Software engineer'), true],
    [
      'whose latest role is, whatever the headline',
      profile('Building things', 'Backend Developer'),
      true,
    ],
    ['who says neither yet', profile(''), true],
    ['with no profile yet', undefined, true],
    ['in another trade', profile('Ward nurse', 'Staff Nurse'), false],
  ])('is someone %s: %#', (_who, theirs, software) => {
    expect(boardFor(theirs, null).software).toBe(software);
  });

  it('starts from where they can work, and else from where they live', () => {
    const here = profile('', undefined, 'Sweden');
    expect(boardFor(here, ['DE', 'EU']).theirs).toEqual(['DE', 'EU']);
    expect(boardFor(here, null).theirs).toEqual(['SE']);
    // They named none they can work in already: where they live is still the likeliest.
    expect(boardFor(here, []).theirs).toEqual(['SE']);
    expect(boardFor(undefined, null).theirs).toEqual([]);
  });
});
