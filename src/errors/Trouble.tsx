import type { ReactNode } from 'react';
import { Stopped } from '../ui/components/Skeleton';
import { ErrorState } from '../ui/components/States';
import type { ErrorEntry } from './errors';
import { ErrorCode, type Shown } from './Failure';

/** How an entry's words end where a button beside them does it. */
const RELOAD = 'Reload the page to try again.';

/**
 * What should be here couldn't be read (DESIGN.md section 6, "Trouble"): the entry's first sentence
 * stands out, and its way on is a button, which loads the page again unless there's less to do. A
 * whole page's says first that nothing's gone: fillfree deletes nothing by itself.
 */
export function Trouble({
  error: { words, code },
  page = false,
  again = 'Try again',
  onAgain,
  after,
  lines,
  ...shown
}: Shown & {
  error: ErrorEntry;
  /** A whole page's, as big as its own words. */
  page?: boolean;
  /** The button's words, where what it does is more than trying again. */
  again?: string;
  /** Tries again, where that's less than the page loaded again. */
  onAgain?: () => void;
  /** A quieter way on. */
  after?: ReactNode;
  /** The lines that were filling in as it loaded, still under what's said. */
  lines?: ReactNode;
}) {
  const [, first = words, rest = ''] = /^(.+?\.)\s+(.+)$/su.exec(words) ?? [];
  const more = rest === RELOAD ? (page ? 'fillfree hasn’t deleted anything.' : '') : rest;
  return (
    <>
      <ErrorState
        title={first}
        page={page}
        action={{
          label: again,
          onPress:
            onAgain ??
            (() => {
              location.reload();
            }),
        }}
        after={after}
        code={<ErrorCode error={{ code }} {...shown} />}
      >
        {more === '' ? undefined : more}
      </ErrorState>
      {lines !== undefined && <Stopped>{lines}</Stopped>}
    </>
  );
}
