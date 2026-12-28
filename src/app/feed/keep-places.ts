import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { showToast } from '../../ui/components/Toast';
import type { JobBoard } from './job-board';

/** Keeps the countries they chose, and says where they couldn't be: whether they're kept. */
export async function keepPlaces(
  board: Pick<JobBoard, 'choose'>,
  places: readonly string[],
): Promise<boolean> {
  try {
    await board.choose(places);
    return true;
  } catch (error) {
    logger.error('Job board: the countries chosen weren’t kept', error);
    showToast({ text: withCode(ERRORS.settingSaved) });
    return false;
  }
}

/**
 * The same from the Jobs page, where choosing none takes the way to choose with it: says where to
 * find it again, and has what's here of the board let go.
 */
export async function keepOnJobs(
  board: Pick<JobBoard, 'choose' | 'ask'>,
  places: readonly string[],
): Promise<boolean> {
  const kept = await keepPlaces(board, places);
  if (kept && places.length === 0) {
    showToast({ text: 'You can turn the job board on in Settings, under Jobs and reminders.' });
    void board.ask();
  }
  return kept;
}
