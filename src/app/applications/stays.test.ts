import { describe, expect, it } from 'vitest';
import type { ApplicationRecord, Stage } from '../../tracker/record';
import { staysOf } from './stays';

/** A moment in December 2026, in the device's own time. */
const on = (day: number, hour = 9, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

type Kept = Parameters<typeof staysOf>[0];
const kept = (
  moves: readonly (readonly [Stage, number])[],
  over: Partial<Kept> = {},
): Pick<ApplicationRecord, 'moves' | 'sentAt' | 'byHand' | 'imported'> => ({
  moves: moves.map(([to, at]) => ({ to, at })),
  ...over,
});

describe('the stages an application stood at', () => {
  it('are where it started, then each it was moved to', () => {
    expect(staysOf(kept([]))).toEqual([{ stage: 'saved' }]);
    expect(staysOf(kept([], { sentAt: on(3) }))).toEqual([{ stage: 'applied' }]);
    expect(staysOf(kept([], { byHand: { stage: 'screening' } }))).toEqual([{ stage: 'screening' }]);
    expect(staysOf(kept([], { imported: { stage: 'offer' } }))).toEqual([{ stage: 'offer' }]);
    // A move that marked it sent isn't where it started.
    expect(staysOf(kept([['applied', on(3)]], { sentAt: on(3) }))).toEqual([
      { stage: 'saved' },
      { stage: 'applied', at: on(3) },
    ]);
  });

  it('leave out a move put back the same day, however many moves it took', () => {
    const at20 = [{ stage: 'applied' }, { stage: 'interviewing', at: on(20) }];
    const sent = { sentAt: on(3) };
    expect(
      staysOf(
        kept(
          [
            ['interviewing', on(20)],
            ['offer', on(23)],
            ['interviewing', on(23, 10)],
          ],
          sent,
        ),
      ),
    ).toEqual(at20);
    expect(
      staysOf(
        kept(
          [
            ['interviewing', on(20)],
            ['offer', on(23)],
            ['rejected', on(23, 9, 5)],
            ['interviewing', on(23, 23, 59)],
          ],
          sent,
        ),
      ),
    ).toEqual(at20);
    // Put back twice in a day, and to where it started.
    expect(
      staysOf(
        kept(
          [
            ['screening', on(23)],
            ['applied', on(23, 10)],
            ['offer', on(23, 11)],
            ['applied', on(23, 12)],
          ],
          sent,
        ),
      ),
    ).toEqual([{ stage: 'applied' }]);
  });

  it('keep one moved back on a later day, and one moved on again', () => {
    const later = kept([
      ['interviewing', on(20)],
      ['rejected', on(23, 23, 59)],
      ['interviewing', on(24, 0, 0)],
    ]);
    expect(staysOf(later).map(({ stage }) => stage)).toEqual([
      'saved',
      'interviewing',
      'rejected',
      'interviewing',
    ]);
    expect(staysOf(later).at(-1)?.at).toBe(on(24, 0, 0));
    // Offered on the 23rd, put back, then offered after all on the 28th.
    expect(
      staysOf(
        kept([
          ['interviewing', on(20)],
          ['offer', on(23)],
          ['interviewing', on(23, 10)],
          ['offer', on(28)],
        ]),
      ),
    ).toEqual([
      { stage: 'saved' },
      { stage: 'interviewing', at: on(20) },
      { stage: 'offer', at: on(28) },
    ]);
    // Moved on and on in one day, and back to the first of those: the day it came there.
    expect(
      staysOf(
        kept([
          ['applied', on(23)],
          ['screening', on(23, 10)],
          ['applied', on(23, 11)],
        ]),
      ),
    ).toEqual([{ stage: 'saved' }, { stage: 'applied', at: on(23) }]);
  });
});
