import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { frameOf } from './frame';
import { OF, PLANNER } from './letter.fixture';

describe('a cover letter’s frame, from code', () => {
  it('dates it today, writes to the employer at its place, and signs with their name', () => {
    expect(frameOf(OF.job, PLANNER, OF.now)).toEqual({
      date: '12 December 2026',
      to: ['Practice Studio', 'Leeds'],
      greeting: 'Dear hiring team at Practice Studio,',
      signOff: 'Kind regards,',
      name: 'Ines Marlow',
    });
  });

  it('greets the hiring team alone, and leaves out what the job and profile don’t say', () => {
    const nameless = Profile.parse({ ...PLANNER, contact: {} });
    expect(frameOf({ title: 'Planner', company: ' ', place: '' }, nameless, OF.now)).toEqual({
      date: '12 December 2026',
      to: [],
      greeting: 'Dear hiring team,',
      signOff: 'Kind regards,',
      name: '',
    });
  });
});
