import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { EVERYWHERE } from '../../job-board/places';
import { comingTo } from '../../job-board/shelves';
import { countriesAsked, isInAnyCountry, type JobSearch, saysWhere } from '../../jobs/search';
import { Button } from '../../ui/components/Button';
import { gettingWords, placesWords } from './board-places';
import styles from './board-choice.module.css';
import type { ReadOf } from './asked-jobs';
import type { JobBoard } from './job-board';
import { keepOnJobs } from './keep-places';
import { PlacesPopover } from './PlacesPopover';
import { NO_BOARD } from './use-board-news';
import { type BoardFiles, useBoardFiles } from './use-board-files';

/** The countries they see the job board's jobs in, as the Jobs page has them. */
interface BoardChoice {
  /** Them, in the head's sentence, with the way to change them. */
  countries?: ReactNode;
  /**
   * Over the list: the ones on their way, why they aren't here, or that they have no jobs, each of
   * the last two with the way to change them, where the head names none.
   */
  line?: ReactNode;
  /** Whether some of what the search looks among is on its way, or couldn't be had: it isn't all. */
  lacks?: BoardFiles | undefined;
}

/** The places whose jobs a search looks among and aren't all here: every country, for a town's. */
function comingFor(search: JobSearch, { coming, lacks }: ReadOf): readonly string[] {
  if (!saysWhere(search)) return coming;
  if (lacks?.length === 0) return [];
  const asked = isInAnyCountry(search) ? [EVERYWHERE] : countriesAsked(search);
  return comingTo(lacks && new Set(lacks), asked);
}

/**
 * The countries whose jobs they see (DESIGN 7, "The job board on the Jobs page"), as the Jobs page
 * says them back, lets them be changed, and waits for the files a search needs.
 */
export function useBoardChoice(
  board: JobBoard | undefined,
  every: ReadOf | undefined,
  search: JobSearch,
  /** How many jobs there are in any country. */
  count: number,
): BoardChoice {
  const read = board?.now ?? NO_BOARD;
  const counts = useSyncExternalStore(read.subscribe, read.value)?.counts;
  const places = every?.places ?? [];
  const coming = every === undefined || places.length === 0 ? [] : comingFor(search, every);
  // Asked for once, whichever they are, and again as another is needed: not as each of them comes.
  const [wanted, setWanted] = useState(coming);
  if (coming.some((place) => !wanted.includes(place))) setWanted(coming);
  const isWhole = places.length === 0 || every?.lacks?.length === 0;
  const { files, again } = useBoardFiles(board?.ask, isWhole ? '' : ['for', ...wanted].join(' '));
  if (board === undefined || every === undefined || places.length === 0) return {};
  // The head counts the jobs in their countries, so it names only the ones that are here.
  const here = places.filter((place) => !every.coming.includes(place));
  const changedBy = (button: ReactNode) =>
    counts === undefined ? undefined : (
      <PlacesPopover
        counts={counts}
        chosen={places}
        onChoose={(chosen) => {
          void keepOnJobs(board, chosen);
        }}
      >
        {button}
      </PlacesPopover>
    );
  const change = () => changedBy(<Button variant="link">Change countries</Button>);
  const none = count === 0;
  const getting = coming.length > 0 && files !== 'failed';
  const line = () => {
    if (getting) {
      return (
        <p role="status" className={styles['says']}>
          {gettingWords(coming, counts)}
        </p>
      );
    }
    if (coming.length > 0) {
      return (
        <>
          <Failure error={ERRORS.boardUnreached} step="jobs" />
          <Button variant="secondary" onPress={again}>
            Try again
          </Button>
          {(here.length === 0 || none) && change()}
        </>
      );
    }
    if (!none) return undefined;
    return (
      <>
        <p className={styles['says']}>No jobs in {placesWords(here)} right now.</p>
        {change()}
      </>
    );
  };
  const said = line();
  return {
    countries:
      here.length === 0
        ? undefined
        : (changedBy(<AriaButton>{placesWords(here)}</AriaButton>) ?? (
            <span>{placesWords(here)}</span>
          )),
    line: said && (
      <div data-glide className={styles['line']}>
        {said}
      </div>
    ),
    lacks: coming.length > 0 ? files : undefined,
  };
}
