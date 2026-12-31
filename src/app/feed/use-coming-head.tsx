import { type ComponentProps, useState, useSyncExternalStore } from 'react';
import { openJobsOf } from '../../job-board/coming';
import { figure } from '../../lib/written-in';
import { Highlighter } from '../../ui/components/Brand';
import type { PageHead } from '../PageHead';
import { useEased } from '../use-eased';
import type { JobBoard } from './job-board';
import { NO_BOARD } from './use-board-news';

/*
 * What the Jobs page's head says while the job board's jobs come for the first time (DESIGN 7,
 * "While they come"): how many are here so far, counting up, and nothing of how well they fit until
 * all of them can say. It's what a restore counts them with (`WelcomeBack.tsx`), for someone who
 * came in before it was over.
 */

/** The jobs that are coming, for the head to count. */
export interface JobsComing {
  coming: JobBoard['coming'];
  /** The countries whose jobs they left out, which aren't counted. */
  leftOut?: readonly string[];
}

/** The count itself, apart so that only it is drawn again as it moves. */
function Count({ all, share }: { all: number; share: number }) {
  const filled = useEased(share);
  const isAll = filled === 1;
  return (
    <>
      {figure(Math.round(all * filled))} jobs{isAll && ','}{' '}
      <Highlighter key={String(isAll)} size="step">
        {isAll ? 'all here.' : 'and counting.'}
      </Highlighter>
    </>
  );
}

/** The head's words for them; none where nothing's coming. */
export function useComingHead(
  of: JobsComing | undefined,
  /** Whether they're put in order by how well they fit once they're here. */
  isByFit: boolean,
): Pick<ComponentProps<typeof PageHead>, 'counting' | 'line' | 'sentence'> | undefined {
  const { subscribe, value } = of?.coming ?? NO_BOARD;
  const last = useSyncExternalStore(subscribe, value);
  // What was told of the ones that came before these says nothing of them.
  const isComing = of !== undefined;
  const [before, setBefore] = useState({ isComing, last });
  if (before.isComing !== isComing) setBefore({ isComing, last });
  if (of === undefined) return undefined;
  const isOver = last === before.last && last?.share === 1;
  const { all, share } = openJobsOf(isOver ? undefined : last, of.leftOut);
  if (all === undefined || share === 0) return { counting: true };
  return {
    line: <Count all={all} share={share} />,
    sentence:
      share < 1
        ? 'The rest join the list once they’re all here. You only wait for them once.'
        : isByFit
          ? 'Putting the ones that fit you best first.'
          : undefined,
  };
}
