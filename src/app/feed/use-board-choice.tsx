import { useSyncExternalStore, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { placesWords } from './board-places';
import styles from './board-choice.module.css';
import type { EveryJob, JobBoard } from './job-board';
import { keepPlaces } from './keep-places';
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
  /** The countries on their way, or why they aren't here. */
  coming: ReactNode;
} {
  const read = board?.now ?? NO_BOARD;
  const index = useSyncExternalStore(read.subscribe, read.value)?.index;
  const places = every?.places ?? [];
  const coming = every?.coming ?? [];
  const { files, again } = useBoardFiles(board?.ask, coming.join(' '));
  // The head counts the jobs listed, so it names only the countries they're in.
  const here = places.filter((place) => !coming.includes(place));
  return {
    countries:
      board === undefined || here.length === 0 ? undefined : index === undefined ? (
        placesWords(here)
      ) : (
        <PlacesPopover
          index={index}
          chosen={places}
          onChoose={(chosen) => {
            void keepPlaces(board, chosen);
          }}
        >
          <AriaButton>{placesWords(here)}</AriaButton>
        </PlacesPopover>
      ),
    coming:
      coming.length === 0 ? undefined : files === 'failed' ? (
        <div data-glide className={styles['unreached']}>
          <Failure error={ERRORS.boardUnreached} step="jobs" />
          <Button variant="secondary" onPress={again}>
            Try again
          </Button>
        </div>
      ) : (
        <p role="status" data-glide className={styles['coming']}>
          Getting the jobs in {placesWords(coming)}…
        </p>
      ),
  };
}
