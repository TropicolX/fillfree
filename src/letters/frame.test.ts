import { describe, expect, it } from 'vitest';
import { Profile } from '../profiles/profile';
import { frameOf } from './frame';
import { OF, PLANNER } from './letter.fixture';

describe('a cover letter’s frame, from code', () => {
  it('dates it today, writes to the employer at its place, and signs with their name', () => {
    expect(frameOf(OF.job, PLANNER, OF.now, 'en-GB')).toEqual({
      date: '12 December 2026',
      to: ['Practice Studio', 'Leeds'],
      greeting: 'Dear hiring team at Practice Studio,',
      signOff: 'Kind regards,',
      name: 'Ines Marlow',
    });
  });

  it('greets the hiring team alone, and leaves out what isn’t given', () => {
    const nameless = Profile.parse({ ...PLANNER, contact: {} });
    const job = { title: 'Planner', company: ' ', place: '' };
    expect(frameOf(job, nameless, OF.now, 'en-GB')).toEqual({
      date: '12 December 2026',
      to: [],
      greeting: 'Dear hiring team,',
      signOff: 'Kind regards,',
      name: '',
    });
  });

  it('dates it as their browser’s language writes a date', () => {
    expect(frameOf(OF.job, PLANNER, OF.now, 'en-GB').date).toBe('12 December 2026');
    expect(frameOf(OF.job, PLANNER, OF.now, 'en-US').date).toBe('December 12, 2026');
  });
});
