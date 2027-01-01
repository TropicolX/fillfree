import { cardsFor } from './cards';
import type { Applying } from './seen';

/**
 * The draft to write ahead of its card (SPEC 4.14), by its field's ID, so it's there by the time
 * they reach the question: the next a card will show after the one shown now (`card`), or the first
 * where none is yet. One at a time and one card ahead: each sees what the last one said, and a form
 * they leave has cost one request at most. None for a question an earlier form's answer is offered
 * on, as its card shows no draft.
 */
export function aheadOf(seen: Applying, card: string | undefined): string | undefined {
  const { steps, aside, resumeKept, kept, typed, held, drafts } = seen;
  const draftOn = (card: string) => drafts.find(({ id }) => id === card);
  if (drafts.some(({ state }) => state === 'writing')) return undefined;
  if (card !== undefined && draftOn(card)?.state === 'waiting') return undefined;
  const next = cardsFor(steps, {
    resumeKept,
    kept,
    typed,
    ...(held === undefined ? {} : { only: held }),
  }).flatMap(({ id, last }) =>
    id === card || last !== undefined || aside.includes(id) ? [] : (draftOn(id) ?? []),
  )[0];
  return next?.state === 'waiting' && next.missed === undefined ? next.id : undefined;
}
