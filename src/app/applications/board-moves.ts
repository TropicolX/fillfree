import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { Stage } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import type { ToastMessage } from '../../ui/components/Toast';
import { STAGE_NAMES } from './board';

/* A card moved on the tracker's board, said in a toast with "Undo". */

/** Moving an application, and putting it back as it was. */
export type Moving = Pick<RecordsRepository, 'move' | 'putBack'>;

/** Where a card stands once it's moved or put back, for focus to follow it there. */
export interface Settled {
  id: string;
  stage: Stage;
}

/**
 * Moves an application to `to` and says so, with "Undo"; where it can't be kept, says that, and
 * it stays where it was. "Undo" puts it back where and as it was, unless it changed after the
 * move, as the agent sending it would. It's done once the card shows back in its place
 * (`settled` resolves), so the toast closes with focus already on the card, not handing it back
 * to where the card was.
 */
export async function moveCard(
  moving: Moving,
  id: string,
  to: Stage,
  {
    say,
    settled,
    unkept,
  }: {
    say: (message: ToastMessage) => void;
    settled: (at: Settled) => void | Promise<void>;
    /** Told where the move couldn't be kept, the card staying where it was. */
    unkept?: () => void;
  },
): Promise<void> {
  let moved: Awaited<ReturnType<Moving['move']>>;
  try {
    moved = await moving.move(id, to);
  } catch (error) {
    logger.error('Applications: a move on the board couldn’t be kept', error);
    say({ text: withCode(ERRORS.moveUnkept) });
    unkept?.();
    return;
  }
  // Gone from the tracker since the board was read: the board reads it gone.
  if (moved === undefined) return;
  const { before } = moved;
  void settled({ id, stage: to });
  const undo = async () => {
    try {
      if (await moving.putBack(moved)) await settled({ id, stage: before.stage });
      else say({ text: 'It changed after the move, so it stays where it is.' });
    } catch (error) {
      logger.error('Applications: a move on the board couldn’t be undone', error);
      say({ text: withCode(ERRORS.moveUndone), undo });
    }
  };
  // An offer is the search's best day: its word on the highlighter (DESIGN 7, "A move to Offer"),
  // its full stop on it too, as a head's marked word has, not left against the mark's edge.
  say({
    text: `Moved to ${STAGE_NAMES[to]}.`,
    undo,
    ...(to === 'offer' && { marked: `${STAGE_NAMES[to]}.` }),
  });
}
