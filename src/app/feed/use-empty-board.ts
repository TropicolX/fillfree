import { useEffect, useState } from 'react';
import type { JobBoard } from './job-board';

/**
 * The company whose job board is there and empty, of those a role's words name: nothing while it's
 * being asked, where there's none, and with no role to ask of.
 */
export function useEmptyBoard(
  board: Pick<JobBoard, 'emptyBoardOf'> | undefined,
  role: string | undefined,
): string | undefined {
  const [told, setTold] = useState<{ role: string; is: string | undefined }>();
  useEffect(() => {
    if (board === undefined || role === undefined) return undefined;
    let isWanted = true;
    void board.emptyBoardOf(role).then((is) => {
      if (isWanted) setTold({ role, is });
    });
    return () => {
      isWanted = false;
    };
  }, [board, role]);
  return told?.role === role ? told?.is : undefined;
}
