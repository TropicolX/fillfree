import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ERRORS } from '../../errors/errors';
import { useNoRoom } from '../../errors/MakeRoom';
import { Trouble } from '../../errors/Trouble';
import { EVERYWHERE, firstToCome, leftOutOf } from '../../job-board/places';
import { comingTo, SEVERAL } from '../../job-board/shelves';
import { countriesAsked, isInAnyCountry, type JobSearch, saysWhere } from '../../jobs/search';
import { Button } from '../../ui/components/Button';
import { placesWords } from './board-places';
import styles from './board-choice.module.css';
import type { ReadOf } from './asked-jobs';
import type { JobBoard } from './job-board';
import { keepOnJobs } from './keep-places';
import { PlacesPopover } from './PlacesPopover';
import { lacksSome, NO_BOARD } from './use-board-news';
import { type BoardFiles, useBoardFiles } from './use-board-files';
import type { JobsComing } from './use-coming-head';

/** The countries they see the job board's jobs in, as the Jobs page has them. */
interface BoardChoice {
  /** Them, in the head's sentence, with the way to change them. */
  countries?: ReactNode;
  /**
   * Over the list: why the ones they chose aren't here, or that they have no jobs, each with the way
   * to change them, where the head names none.
   */
  line?: ReactNode;
  /** Whether some of what the search looks among is on its way, or couldn't be had: it isn't all. */
  lacks?: BoardFiles | undefined;
  /** Every country's jobs as they come, to count. Of some countries', it's only said they're coming. */
  soFar?: JobsComing | undefined;
  /**
   * Whether the list stays as it is until all that's on its way is here, in any country, and what
   * says how well they fit: once the jobs in one of the countries they'd look in first are all
   * listed, so that it changes under them once.
   */
  holds?: boolean;
  /** Which of what the page is of that is, whatever's looked for: jobs, or only their fits. */
  waitsFor?: 'jobs' | 'fits' | undefined;
}

/** The places whose jobs a search looks among and aren't all here: every country, for a town's. */
function comingFor(search: JobSearch, { coming, lacks }: ReadOf): readonly string[] {
  if (!saysWhere(search)) return coming;
  if (lacks?.length === 0) return [];
  const asked = isInAnyCountry(search) ? [EVERYWHERE] : countriesAsked(search);
  return comingTo(lacks && new Set(lacks), asked);
}

/** Whether every job in one of the countries they'd look in first is here: in any, for none. */
function isFirstHere({ places, theirs, lacks, here }: ReadOf): boolean {
  const first = firstToCome(places, theirs);
  // A country's jobs that are open to others too come after its own.
  const others = lacks && new Set(lacks.filter((shelf) => shelf !== SEVERAL));
  return first.length === 0 ? here >= 1 : comingTo(others, first).length < first.length;
}

/**
 * The countries whose jobs they see (DESIGN 7, "The job board on the Jobs page"), as the Jobs page
 * says them back, lets them be changed, and has the files that aren't here yet asked for.
 */
export function useBoardChoice(
  board: JobBoard | undefined,
  every: ReadOf | undefined,
  search: JobSearch,
  /** How many jobs there are in any country. */
  count: number,
  /** Told once what isn't here has come, or couldn't be had. */
  onAnswer: () => void,
): BoardChoice {
  const read = board?.now ?? NO_BOARD;
  const counts = useSyncExternalStore(read.subscribe, read.value)?.counts;
  const places = every?.places ?? [];
  const coming = every === undefined || places.length === 0 ? [] : comingFor(search, every);
  // Asked for once, whichever they are, and again as another is needed: not as each of them comes.
  const [wanted, setWanted] = useState(coming);
  if (coming.some((place) => !wanted.includes(place))) setWanted(coming);
  const isWhole = places.length === 0 || every?.lacks?.length === 0;
  // The words of their profile can have changed since the last refresh, so it's asked for theirs.
  const lacksFits = lacksSome(every);
  const { files, again } = useBoardFiles(
    board?.ask,
    isWhole ? (lacksFits ? 'fits' : '') : ['for', ...wanted].join(' '),
    onAnswer,
  );
  const noRoom = useNoRoom();
  if (board === undefined || every === undefined || places.length === 0) return {};
  const isComing = files === 'coming';
  // The head names the ones whose jobs it counts: not one that couldn't be had.
  const here = places.filter((place) => !every.coming.includes(place));
  const named = isComing ? places : here;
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
  const line = () => {
    if (coming.length > 0) {
      // Rows, or the head's count, are what's seen of them until then.
      if (isComing) return undefined;
      return (
        <>
          <Trouble
            error={noRoom ? ERRORS.boardNoRoom : ERRORS.boardUnreached}
            step="jobs"
            onAgain={again}
          />
          {(here.length === 0 || none || noRoom) && change()}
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
  const waitsFor = !isComing
    ? undefined
    : every.coming.length > 0
      ? 'jobs'
      : every.lacksFits === true
        ? 'fits'
        : undefined;
  return {
    countries:
      named.length === 0
        ? undefined
        : (changedBy(<AriaButton>{placesWords(named)}</AriaButton>) ?? (
            <span>{placesWords(named)}</span>
          )),
    line: said && (
      <div data-glide className={styles['line']}>
        {said}
      </div>
    ),
    lacks: coming.length > 0 ? files : undefined,
    holds: isComing && isFirstHere(every),
    waitsFor,
    soFar:
      waitsFor === 'jobs' && places.includes(EVERYWHERE)
        ? { coming: board.coming, leftOut: leftOutOf(places) }
        : undefined,
  };
}
