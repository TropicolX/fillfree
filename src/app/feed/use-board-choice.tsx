import { useSyncExternalStore, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { countriesAsked, type JobSearch } from '../../jobs/search';
import { Button } from '../../ui/components/Button';
import { placesToAdd, placesWords, withAdded } from './board-places';
import styles from './board-choice.module.css';
import type { ReadOf } from './asked-jobs';
import type { JobBoard } from './job-board';
import { keepOnJobs, keepPlaces } from './keep-places';
import { PlacesPopover } from './PlacesPopover';
import { NO_BOARD } from './use-board-news';
import { useBoardFiles } from './use-board-files';

/** What the page's search asks, for the countries it names. */
interface Asked {
  search: JobSearch;
  /** How many jobs are listed in all. */
  count: number;
  /** Whether the search finds nothing, so the page has a state in the list's place. */
  nothing: boolean;
  /** The ones it names are theirs now, and the way to add them is about to go. */
  onAdded: () => void;
}

/** A country the search names that isn't one of theirs, though the board has jobs there. */
interface ToAdd {
  title: string;
  has: string;
  action: { label: string; onPress: () => void };
}

/** The countries they see the job board's jobs in, as the Jobs page has them. */
interface BoardChoice {
  /** Them, in the head's sentence, with the way to change them. */
  countries?: ReactNode;
  /**
   * Over the list: the ones on their way, why they aren't here, or that they have no jobs, each of
   * the last two with the way to change them, where the head names none. Else the one to add, where
   * the search finds some jobs without it.
   */
  line?: ReactNode;
  /** The one to add, for the state in the list's place where the search finds nothing. */
  toAdd?: ToAdd | undefined;
  /** Whether one the search names is on its way, so what it finds isn't all there is. */
  awaited?: boolean;
}

/**
 * The countries whose jobs they see (DESIGN 7, "The job board on the Jobs page"), as the Jobs page
 * says them back, lets them be changed, offers the one a search names, and waits for their files.
 */
export function useBoardChoice(
  board: JobBoard | undefined,
  every: ReadOf | undefined,
  { search, count, nothing, onAdded }: Asked,
): BoardChoice {
  const read = board?.now ?? NO_BOARD;
  const counts = useSyncExternalStore(read.subscribe, read.value)?.counts;
  const places = every?.places ?? [];
  const coming = every?.coming ?? [];
  const { files, again } = useBoardFiles(board?.ask, coming.join(' '));
  if (board === undefined || every === undefined || places.length === 0) return {};
  // The head counts the jobs listed, so it names only the countries they're in.
  const here = places.filter((place) => !coming.includes(place));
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
  const asked = countriesAsked(search);
  const named = counts && placesToAdd(asked, places, counts);
  const toAdd: ToAdd | undefined = named && {
    title: named.title,
    has: named.has,
    action: {
      label: named.add,
      onPress: () => {
        void keepPlaces(board, withAdded(places, named.ids)).then((kept) => {
          if (kept) onAdded();
        });
      },
    },
  };
  const change = () => changedBy(<Button variant="link">Change countries</Button>);
  const none = count === 0;
  const getting = coming.length > 0 && files !== 'failed';
  const line = () => {
    if (getting) {
      return (
        <p role="status" className={styles['says']}>
          Getting the jobs in {placesWords(coming)}…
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
    if (none) {
      return (
        <>
          <p className={styles['says']}>No software jobs in {placesWords(here)} right now.</p>
          {change()}
        </>
      );
    }
    if (toAdd === undefined || nothing) return undefined;
    return (
      <>
        <p className={styles['says']}>
          {toAdd.title} {toAdd.has}
        </p>
        <Button variant="link" onPress={toAdd.action.onPress}>
          {toAdd.action.label}
        </Button>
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
    toAdd,
    awaited: getting && asked.some((code) => coming.includes(code)),
  };
}
