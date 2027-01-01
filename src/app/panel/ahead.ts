import { cardsFor } from './cards';
import type { Applying } from './seen';

/**
 * The draft to write ahead of its card (SPEC 4.14), by its field's ID, so it's there by the time
 * they reach the question: the next a card will show after the one shown now (`card`), or the first
 * where none is yet. One at a time and one card ahead: each sees what the last one said, and a form
 * they leave has cost one request at most, whatever came of it (`refusedEarly`). A question an
 * earlier form's answer is offered on, or whose tap card is open, is passed over, as its card shows
 * no draft; and while their AI is still matching the next to an earlier answer, nothing is written.
 */
export function aheadOf(seen: Applying, card: string | undefined): string | undefined {
  const { steps, aside, resumeKept, kept, typed, drafts, tap, matching, refusedEarly } = seen;
  const draftOn = (card: string) => drafts.find(({ id }) => id === card);
  if (drafts.some(({ state }) => state === 'writing')) return undefined;
  if (card === undefined && refusedEarly) return undefined;
  if (card !== undefined && draftOn(card)?.state === 'waiting') return undefined;
  const next = cardsFor(steps, { resumeKept, kept, typed }).flatMap(({ id, last }) =>
    id === card || last !== undefined || aside.includes(id) || (tap?.id === id && !tap.closed)
      ? []
      : (draftOn(id) ?? []),
  )[0];
  if (next?.state !== 'waiting' || next.missed !== undefined) return undefined;
  return matching.includes(next.id) ? undefined : next.id;
}
