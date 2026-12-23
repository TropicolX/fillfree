import type { ApplicationRecord, Stage } from '../../tracker/record';
import { dayOf } from './next-steps';

/** A stage an application stood at, and when a move brought it there: none where it started. */
export interface Stay {
  stage: Stage;
  at?: number;
}

/** Where it stood before any move: where it was added or imported, else sent, else saved. */
function startOf({
  moves,
  sentAt,
  byHand,
  imported,
}: Pick<ApplicationRecord, 'moves' | 'sentAt' | 'byHand' | 'imported'>): Stage {
  const cameIn = (imported ?? byHand)?.stage;
  if (cameIn !== undefined) return cameIn;
  const first = moves[0];
  return sentAt !== undefined && (first === undefined || sentAt < first.at) ? 'applied' : 'saved';
}

/**
 * The stages it stood at, in order, as a person would tell them: a move put back the same day is a
 * slip, so it never left the stage it's back at, and never stood at the ones between. Its history
 * still lists every move.
 */
export function staysOf(
  record: Pick<ApplicationRecord, 'moves' | 'sentAt' | 'byHand' | 'imported'>,
): readonly Stay[] {
  const stays: Stay[] = [{ stage: startOf(record) }];
  for (const { to, at } of record.moves) {
    const day = dayOf(at);
    // The stage it began that day at, and the last stay from there on at the stage it's moved to.
    const began = stays.findLastIndex((stay) => stay.at === undefined || dayOf(stay.at) !== day);
    const back = stays.findLastIndex((stay, index) => index >= began && stay.stage === to);
    if (back === -1) stays.push({ stage: to, at });
    else stays.length = back + 1;
  }
  return stays;
}
