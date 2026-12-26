import { useSyncExternalStore, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { placesWords } from './board-places';
import styles from './board-choice.module.css';
import type { EveryJob, JobBoard } from './job-board';
import { keepOnJobs } from './keep-places';
import { PlacesPopover } from './PlacesPopover';
import { NO_BOARD } from './use-board-news';
import { useBoardFiles } from './use-board-files';

/**
 * The countries whose jobs they see (DESIGN 7, "The job board on the Jobs page"), as the Jobs page
 * says them back, lets them be changed, and waits for their files.
 */
export function useBoardChoice(
  board: JobBoard | undefined,
  every: EveryJob | undefined,
): {
  /** The countries chosen, in the head's sentence, with the way to change them. */
  countries: ReactNode;
  /**
   * The countries on their way, why they aren't here, or that they have no jobs: each of the last
   * two with the way to change them, where the head names none.
   */
  line: ReactNode;
} {
  const read = board?.now ?? NO_BOARD;
  const index = useSyncExternalStore(read.subscribe, read.value)?.index;
  const places = every?.places ?? [];
  const coming = every?.coming ?? [];
  const { files, again } = useBoardFiles(board?.ask, coming.join(' '));
  if (board === undefined || every === undefined || places.length === 0) {
    return { countries: undefined, line: undefined };
  }
  // The head counts the jobs listed, so it names only the countries they're in.
  const here = places.filter((place) => !coming.includes(place));
  const none = every.jobs.length === 0;
  const changedBy = (button: ReactNode) =>
    index === undefined ? undefined : (
      <PlacesPopover
        index={index}
        chosen={places}
        onChoose={(chosen) => {
          void keepOnJobs(board, chosen);
        }}
      >
        {button}
      </PlacesPopover>
    );
  return {
    countries:
      here.length === 0
        ? undefined
        : (changedBy(<AriaButton>{placesWords(here)}</AriaButton>) ?? placesWords(here)),
    line:
      coming.length === 0 && !none ? undefined : (
        <div data-glide className={styles['line']}>
          {coming.length > 0 && files !== 'failed' ? (
            <p role="status" className={styles['says']}>
              Getting the jobs in {placesWords(coming)}…
            </p>
          ) : (
            <>
              {coming.length === 0 ? (
                <p className={styles['says']}>No software jobs in {placesWords(here)} right now.</p>
              ) : (
                <>
                  <Failure error={ERRORS.boardUnreached} step="jobs" />
                  <Button variant="secondary" onPress={again}>
                    Try again
                  </Button>
                </>
              )}
              {(here.length === 0 || none) &&
                changedBy(<Button variant="link">Change countries</Button>)}
            </>
          )}
        </div>
      ),
  };
}
