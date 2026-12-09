import { describe, expect, it } from 'vitest';
import { Profile } from '../../profiles/profile';
import { practiceJob } from './practice';

const role = (title: string, start: string, end: string | null, current = false) => ({
  id: `role ${title}`,
  company: 'Tidewater Ferries',
  title,
  start,
  end,
  current,
});

const profile = (experience: ReturnType<typeof role>[]) =>
  Profile.parse({ id: 'p1', createdAt: 1, updatedAt: 1, name: 'Mine', experience });

describe('the job the practice application is for', () => {
  it('is the role they are in now', () => {
    const roles = [role('Deckhand', '2015', '2018'), role('Harbour Pilot', '2018', null, true)];
    expect(practiceJob(profile(roles))).toBe('Harbour Pilot');
  });

  it('is their latest role when none is marked current', () => {
    const roles = [role('Deckhand', '2015', '2018'), role('Ferry Mate', '2018', '2024')];
    expect(practiceJob(profile(roles))).toBe('Ferry Mate');
  });

  it('is an open application with no role to name', () => {
    expect(practiceJob(undefined)).toBe('General application');
    expect(practiceJob(profile([]))).toBe('General application');
    expect(practiceJob(profile([role('', '2018', null, true)]))).toBe('General application');
  });
});
