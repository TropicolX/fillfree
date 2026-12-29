import { useEffect, useState } from 'react';
import type { JobBoard } from './job-board';

/** What's known of a role's words: the company they name whose job board is empty, where one is. */
export interface EmptyBoardOf {
  company: string | undefined;
}
const NONE: EmptyBoardOf = { company: undefined };

/**
 * The company whose job board is there and empty, of those a role's words name: nothing while it's
 * being asked, and with no role to ask of.
 */
export function useEmptyBoard(
  board: Pick<JobBoard, 'emptyBoardOf'> | undefined,
  role: string | undefined,
): EmptyBoardOf | undefined {
  const [told, setTold] = useState<{ role: string; is: EmptyBoardOf }>();
  useEffect(() => {
    if (board === undefined || role === undefined) return undefined;
    let isWanted = true;
    void board.emptyBoardOf(role).then((company) => {
      if (isWanted) setTold({ role, is: { company } });
    });
    return () => {
      isWanted = false;
    };
  }, [board, role]);
  if (role === undefined) return undefined;
  if (board === undefined) return NONE;
  return told?.role === role ? told.is : undefined;
}
