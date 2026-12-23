import { describe, expect, it } from 'vitest';
import type { ApplicationRecord, Stage } from '../../tracker/record';
import { goesFurther, trackOf } from './stage-track';

/* An application's stage track: the way from Saved to Offer, each stage with its day. */

const DAY = 24 * 60 * 60 * 1000;
const KEPT = Date.UTC(2026, 11, 1);

type Kept = Parameters<typeof trackOf>[0];

const kept = (more: Partial<Kept> = {}): Kept => ({
  stage: 'saved',
  createdAt: KEPT,
  moves: [],
  ...more,
});

const moved = (to: Stage, days: number): ApplicationRecord['moves'][number] => ({
  to,
  at: KEPT + days * DAY,
});

/** Days from when it was kept: "+3", "-20". */
const fromKept = (at: number) => {
  const days = (at - KEPT) / DAY;
  return `${days < 0 ? '' : '+'}${String(days)}`;
};

/** The track as "stage state day", the day counted from when it was kept. */
const read = (record: Kept) =>
  trackOf(record).map(({ stage, state, at }) =>
    [stage, state, at === undefined ? '' : fromKept(at)].join(' ').trim(),
  );

describe('an application’s stage track', () => {
  it('shows the whole way from Saved, with nothing reached past where it stands', () => {
    expect(read(kept())).toEqual([
      'saved current +0',
      'applied upcoming',
      'screening upcoming',
      'interviewing upcoming',
      'offer upcoming',
    ]);
  });

  it('gives each stage reached the day it got there: Applied the day it was sent', () => {
    const record = kept({
      stage: 'interviewing',
      sentAt: KEPT + 3 * DAY,
      moves: [moved('screening', 5), moved('interviewing', 9)],
    });
    expect(read(record)).toEqual([
      'saved done +0',
      'applied done +3',
      'screening done +5',
      'interviewing current +9',
      'offer upcoming',
    ]);
  });

  it('takes the latest move to a stage, and no day for one passed over', () => {
    const record = kept({
      stage: 'interviewing',
      sentAt: KEPT + 1 * DAY,
      moves: [moved('interviewing', 4), moved('applied', 5), moved('interviewing', 8)],
    });
    expect(read(record)).toEqual([
      'saved done +0',
      'applied done +1',
      'screening done',
      'interviewing current +8',
      'offer upcoming',
    ]);
  });

  it('gives no day to Saved where it was kept as it went, and none past a stage moved back from', () => {
    const record = kept({
      stage: 'applied',
      sentAt: KEPT,
      moves: [moved('screening', 2), moved('applied', 3)],
    });
    expect(read(record)).toEqual([
      'saved done',
      'applied current +0',
      'screening upcoming',
      'interviewing upcoming',
      'offer upcoming',
    ]);
  });

  it('leaves out a move put back the same day: the day it had stays, and it never got there', () => {
    const slip = [moved('interviewing', 9), moved('offer', 12), moved('interviewing', 12)];
    const interviewing = kept({ stage: 'interviewing', sentAt: KEPT + 3 * DAY, moves: slip });
    expect(read(interviewing)).toEqual([
      'saved done +0',
      'applied done +3',
      'screening done',
      'interviewing current +9',
      'offer upcoming',
    ]);
    // Rejected since, it got as far as Interviewing.
    const rejected = kept({
      stage: 'rejected',
      sentAt: KEPT + 3 * DAY,
      moves: [...slip, moved('rejected', 20)],
    });
    expect(read(rejected)).toEqual([
      'saved done +0',
      'applied done +3',
      'screening done',
      'interviewing done +9',
      'rejected current +20',
    ]);
  });

  it('gives the stage it was added or imported at the day it came in, and none to those before', () => {
    expect(read(kept({ stage: 'screening', byHand: { stage: 'screening' } }))).toEqual([
      'saved done',
      'applied done',
      'screening current +0',
      'interviewing upcoming',
      'offer upcoming',
    ]);
    const imported = kept({
      stage: 'offer',
      sentAt: KEPT - 20 * DAY,
      imported: { stage: 'offer' },
    });
    expect(read(imported)).toEqual([
      'saved done',
      'applied done -20',
      'screening done',
      'interviewing done',
      'offer current +0',
    ]);
  });

  it('ends at Rejected after the furthest stage reached, and shows none after it', () => {
    const record = kept({
      stage: 'rejected',
      sentAt: KEPT + 2 * DAY,
      moves: [moved('screening', 4), moved('rejected', 7)],
    });
    expect(read(record)).toEqual([
      'saved done +0',
      'applied done +2',
      'screening done +4',
      'rejected current +7',
    ]);
  });

  it('counts a Rejected one as sent, with Applied on its way where no day says so', () => {
    expect(read(kept({ stage: 'rejected', moves: [moved('rejected', 6)] }))).toEqual([
      'saved done +0',
      'applied done',
      'rejected current +6',
    ]);
  });

  it('ends at Withdrawn where it was left, sent or not', () => {
    expect(read(kept({ stage: 'withdrawn', moves: [moved('withdrawn', 2)] }))).toEqual([
      'saved done +0',
      'withdrawn current +2',
    ]);
    const sent = kept({ stage: 'withdrawn', sentAt: KEPT + DAY, moves: [moved('withdrawn', 3)] });
    expect(read(sent)).toEqual(['saved done +0', 'applied done +1', 'withdrawn current +3']);
  });
});

describe('a move that goes further along the way', () => {
  it('is one to a later stage on it, or to Offer from anywhere', () => {
    expect(goesFurther('saved', 'applied')).toBe(true);
    expect(goesFurther('screening', 'interviewing')).toBe(true);
    expect(goesFurther('applied', 'offer')).toBe(true);
    expect(goesFurther('rejected', 'offer')).toBe(true);
  });

  it('isn’t a step back, an end, a way back from one, or Offer to Offer', () => {
    expect(goesFurther('interviewing', 'screening')).toBe(false);
    expect(goesFurther('applied', 'rejected')).toBe(false);
    expect(goesFurther('screening', 'withdrawn')).toBe(false);
    expect(goesFurther('rejected', 'interviewing')).toBe(false);
    expect(goesFurther('offer', 'offer')).toBe(false);
  });
});
