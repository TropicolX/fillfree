import type { KeptInterview } from '../../calendars/kept-interviews';
import type { ApplicationRecord } from '../../tracker/record';
import { shortDay } from '../short-day';
import { STAGE_NAMES } from './board';
import { WENT_WORDS } from './interview-words';
import { dayOf } from './next-steps';

/*
 * The words of an application's page under its head: what it told them when it was sent, and
 * what happened to it.
 */

/**
 * Whether fillfree sent it: its agent, or a record kept before it said who, as only the agent
 * marked one sent then.
 */
const byTheAgent = ({ sentBy }: Pick<ApplicationRecord, 'sentBy'>) => sentBy !== 'person';

/**
 * "fillfree sent it on 3 Dec." or "You sent it on 3 Dec."; nothing for one not sent.
 */
export function sentWords(
  record: Pick<ApplicationRecord, 'sentAt' | 'sentBy'>,
  now: number,
  locale?: string,
): string | undefined {
  if (record.sentAt === undefined) return undefined;
  const day = shortDay(record.sentAt, now, locale);
  return `${byTheAgent(record) ? 'fillfree' : 'You'} sent it on ${day}.`;
}

/** Each document as its line names what it was. */
export const DOCUMENT_NAMES: Record<ApplicationRecord['documents'][number]['kind'], string> = {
  resume: 'Resume',
  'cover-letter': 'Cover letter',
};

/** Something that happened to an application, and when. */
export interface Happened {
  words: string;
  at: number;
}

/**
 * What happened to it, the latest first: each move, its sending, its saving, and each interview
 * they said how it went, on its day. A move to
 * Applied that marked it sent says so itself, so its sending isn't said again; one kept as it
 * was sent was never saved first. One added by hand was added, at its stage, not saved; the day it
 * was sent as it was added is said where it was another, and any sending after as any is. A
 * record kept before moves were kept has none.
 */
export function historyOf(
  record: Pick<
    ApplicationRecord,
    'createdAt' | 'moves' | 'sentAt' | 'sentBy' | 'byHand' | 'imported'
  >,
  interviews: readonly Pick<KeptInterview, 'start' | 'went'>[] = [],
): Happened[] {
  const { createdAt, moves, sentAt, byHand, imported } = record;
  const saidByAMove = moves.some(({ to, at }) => to === 'applied' && at === sentAt);
  // Kept as it went, as one sent by hand with no record is: never saved first.
  const keptAsSent = sentAt === createdAt;
  // Sent as it was added or imported, on that day: the add says it. A day given as it was added
  // is at or before its adding; a sending after it is said as any is.
  const sentAsAdded =
    (byHand ?? imported) !== undefined &&
    sentAt !== undefined &&
    sentAt <= createdAt &&
    dayOf(sentAt) === dayOf(createdAt);
  const first: Happened[] =
    imported !== undefined
      ? [{ words: `Imported, at ${STAGE_NAMES[imported.stage]}`, at: createdAt }]
      : byHand !== undefined
        ? [{ words: `Added to ${STAGE_NAMES[byHand.stage]}`, at: createdAt }]
        : keptAsSent
          ? []
          : [{ words: 'Saved', at: createdAt }];
  // In the order they happened, so a sending and the move that made it, at one moment, keep it.
  const happened: Happened[] = [
    ...first,
    ...(sentAt === undefined || saidByAMove || sentAsAdded
      ? []
      : [{ words: byTheAgent(record) ? 'Sent by fillfree' : 'Applied', at: sentAt }]),
    ...moves.map(({ to, at }) => ({ words: `Moved to ${STAGE_NAMES[to]}`, at })),
    ...interviews.flatMap(({ start, went }) =>
      went === undefined ? [] : [{ words: `Interview: ${WENT_WORDS[went].history}`, at: start }],
    ),
  ];
  return happened
    .map((each, order) => ({ each, order }))
    .sort((one, other) => other.each.at - one.each.at || other.order - one.order)
    .map(({ each }) => each);
}
