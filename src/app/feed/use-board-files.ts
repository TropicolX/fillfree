import { useCallback, useEffect, useState } from 'react';

/** What a page waits for from the job board: on its way, or couldn't be had. */
export type BoardFiles = 'coming' | 'failed';

/**
 * Has the background get what the page is `without`, words for it that change as it does: nothing
 * where it has everything. The page sees it come by itself, as what's kept is read live; this is
 * whether to wait, and a way to ask again.
 */
export function useBoardFiles(
  ask: (() => Promise<boolean>) | undefined,
  without: string,
): { files: BoardFiles | undefined; again: () => void } {
  const [failed, setFailed] = useState<string>();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (ask === undefined || without === '') return undefined;
    let live = true;
    void ask().then((came) => {
      if (live && !came) setFailed(without);
    });
    return () => {
      live = false;
    };
  }, [ask, without, tries]);
  const again = useCallback(() => {
    setFailed(undefined);
    setTries((now) => now + 1);
  }, []);
  return {
    files: without === '' ? undefined : failed === without ? 'failed' : 'coming',
    again,
  };
}
