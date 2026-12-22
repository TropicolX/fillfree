import { describe, expect, it } from 'vitest';
import { sinceWords, type CameSince } from './since-words';

/** A moment on a day of December 2026, in the device's own time. */
const at = (date: number, hour = 9) => new Date(2026, 11, date, hour).getTime();
const NOW = at(22);
const came = (more: Partial<CameSince>): CameSince => ({
  since: at(21, 18),
  jobs: 0,
  sent: 0,
  interviews: 0,
  ...more,
});

describe('what came since the last visit, in words', () => {
  it('says each part that isn’t none, in order, the queue’s and the interviews’ linked', () => {
    expect(sinceWords(came({ jobs: 14, sent: 2, interviews: 1 }), NOW, 'en-GB')).toEqual({
      when: 'Since yesterday:',
      parts: [
        { words: '14 new jobs' },
        { words: '2 sent from your queue', to: 'applications' },
        { words: '1 interview found', to: 'interviews' },
      ],
    });
    expect(sinceWords(came({ jobs: 1, interviews: 2 }), NOW, 'en-GB')?.parts).toEqual([
      { words: '1 new job' },
      { words: '2 interviews found', to: 'interviews' },
    ]);
    expect(sinceWords(came({ jobs: 1200 }), NOW, 'en-GB')?.parts).toEqual([
      { words: '1,200 new jobs' },
    ]);
  });

  it('says when it counts from: yesterday, the day’s name within the week, else its date', () => {
    const when = (since: number, now = NOW) => sinceWords(came({ since, jobs: 3 }), now, 'en-GB');
    expect(when(at(21, 0))?.when).toBe('Since yesterday:');
    expect(when(at(16, 18))?.when).toBe('Since Wednesday:');
    expect(when(at(15, 18))?.when).toBe('Since 15\u00a0December:');
    expect(when(new Date(2025, 10, 30, 12).getTime())?.when).toBe(
      'Since 30\u00a0November\u00a02025:',
    );
  });

  it('says nothing where nothing came, or where it counts from today', () => {
    expect(sinceWords(came({}), NOW, 'en-GB')).toBeUndefined();
    expect(sinceWords(came({ since: at(22, 7), jobs: 3 }), NOW, 'en-GB')).toBeUndefined();
  });
});
