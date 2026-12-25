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
