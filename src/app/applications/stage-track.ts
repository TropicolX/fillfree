import type { ApplicationRecord, Stage } from '../../tracker/record';

/*
 * An application's stage track (DESIGN, "An application's page", "The stage track"): the way from
 * Saved to Offer, each stage with the day it got there, or ended at Rejected or Withdrawn after
 * the furthest stage it reached.
 */

/** The way an application goes, from kept to offered. */
const WAY = [
  'saved',
  'applied',
  'screening',
  'interviewing',
  'offer',
] as const satisfies readonly Stage[];

/**
 * Whether a move from `from` to `to` goes further along the way, as the track draws it growing:
 * to a later stage on it, or to Offer from anywhere (DESIGN, "The stage track").
 */
export function goesFurther(from: Stage, to: Stage): boolean {
  if (to === 'offer') return from !== 'offer';
  const way: readonly Stage[] = WAY;
  const before = way.indexOf(from);
  return before >= 0 && way.indexOf(to) > before;
}

/** Where one is reached: passed, at it now, or still to come. */
export type TrackState = 'done' | 'current' | 'upcoming';

/** One stage on the track: its state, and the day it got there where that's known. */
export interface OnTrack {
  stage: Stage;
  state: TrackState;
  at?: number;
}

type Kept = Pick<
  ApplicationRecord,
  'stage' | 'createdAt' | 'sentAt' | 'moves' | 'byHand' | 'imported'
>;

/**
 * The day it got to a stage: the latest move to it; Applied's, the day it was sent; Saved's, the
 * day it was kept, where it started there; and the day it came in, for the stage it was added or
 * imported at. Undefined where it never got there, or did with no day kept.
 */
function dayAt(record: Kept, stage: Stage): number | undefined {
  const { createdAt, sentAt, moves, byHand, imported } = record;
  const moved = moves.reduce<number | undefined>(
    (latest, { to, at }) => (to === stage && (latest === undefined || at > latest) ? at : latest),
    undefined,
  );
  const cameIn = (imported ?? byHand)?.stage;
  if (stage === 'applied' && sentAt !== undefined) return sentAt;
  if (moved !== undefined) return moved;
  if (cameIn !== undefined) return cameIn === stage ? createdAt : undefined;
  // Kept as it went, as one sent by hand with no record is, it never stood at Saved.
  return stage === 'saved' && sentAt !== createdAt ? createdAt : undefined;
}

/**
 * The track for an application: on the way, every stage of it, those before its own passed;
 * ended, the way up to the furthest stage it reached (at least Applied where it was rejected, as
 * it was sent), then the end.
 */
export function trackOf(record: Kept): OnTrack[] {
  const at = (stage: Stage) => {
    const day = dayAt(record, stage);
    return day === undefined ? {} : { at: day };
  };
  const here = WAY.findIndex((stage) => stage === record.stage);
  if (here !== -1)
    return WAY.map((stage, index): OnTrack => {
      if (index > here) return { stage, state: 'upcoming' };
      return { stage, state: index === here ? 'current' : 'done', ...at(stage) };
    });
  const reached = WAY.reduce(
    (furthest, stage, index) =>
      dayAt(record, stage) === undefined ? furthest : Math.max(furthest, index),
    record.stage === 'rejected' ? 1 : 0,
  );
  return [
    ...WAY.slice(0, reached + 1).map((stage): OnTrack => ({ stage, state: 'done', ...at(stage) })),
    { stage: record.stage, state: 'current', ...at(record.stage) },
  ];
}
