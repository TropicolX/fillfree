import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { ERRORS, withCode } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { ApplicationRecord } from '../../tracker/record';
import { Sheet } from '../../ui/components/Overlay';
import { showToast } from '../../ui/components/Toast';
import { csvIn } from './csv-file';
import { importedWords, partsNamed } from './csv-import';
import { tableOf, type Unread } from './csv-table';
import { type Importing, ImportSheet, type Picked } from './ImportSheet';

export type { Importing } from './ImportSheet';

/** What's said of a file that gives no table: theirs to change, so with no code. */
const UNREAD: Record<Unread, string> = {
  empty: 'That file has no rows to import.',
  'not-csv': 'That file isn’t a CSV. Save it as CSV, then import that.',
  'too-big': 'That file is over 5 MB. Import it in parts.',
  'too-many': 'That file has more than 5,000 rows. Import it in parts.',
};

/**
 * "Import CSV" (SPEC 4.11; DESIGN 7, "Importing applications from a CSV"): the file chosen is read
 * as a table, then the sheet asks which column holds each part, adds them all in one go, and says
 * so in a toast with "Undo". Focus goes back to "Import CSV" once they're on the board.
 */
export function useImport({
  importing,
  button,
  showsBoard,
  onlyThese,
  onEmptied,
  now,
}: {
  importing: Importing | undefined;
  /** "Import CSV" at the board's head, or the empty state's "import a CSV". */
  button: RefObject<HTMLButtonElement | null>;
  /** The board shows, with "Import CSV" at its head. */
  showsBoard: boolean;
  /** Whether these are every application there is. */
  onlyThese: (ids: readonly string[]) => boolean;
  /** Told once "Undo" has taken every application there was off the board. */
  onEmptied: () => void;
  now: () => number;
}) {
  // The file stays as the sheet closes, so it keeps its rows while it goes.
  const [picked, setPicked] = useState<Picked>();
  const [open, setOpen] = useState(false);
  const reading = useRef(false);
  // Imported, focus goes to "Import CSV" once the sheet has gone and the board shows: from the
  // empty state, what the sheet would give it back to is gone, and the browser's file picker
  // may have taken it from the button that opened it.
  const backToButton = useRef(false);
  const sheetUp = useRef(false);
  const boardUp = useRef(showsBoard);
  const focusBack = useCallback(() => {
    if (!backToButton.current || sheetUp.current || !boardUp.current) return;
    backToButton.current = false;
    requestAnimationFrame(() => {
      button.current?.focus();
    });
  }, [button]);
  useEffect(() => {
    boardUp.current = showsBoard;
    focusBack();
  }, [showsBoard, focusBack]);
  const present = useCallback(
    (up: boolean) => {
      sheetUp.current = up;
      focusBack();
    },
    [focusBack],
  );
  const choose = async (files: FileList | null) => {
    const file = files?.[0];
    if (file === undefined || reading.current) return;
    reading.current = true;
    try {
      const csv = await csvIn(new Uint8Array(await file.arrayBuffer()));
      const read = typeof csv === 'string' ? { unread: csv } : tableOf(csv, partsNamed);
      if ('unread' in read) {
        showToast({ text: UNREAD[read.unread] });
      } else {
        setPicked((was) => ({ name: file.name, table: read.table, pick: (was?.pick ?? 0) + 1 }));
        setOpen(true);
      }
    } catch (error) {
      logger.error('Applications: a CSV chosen to import wasn’t read', error);
      showToast({ text: withCode(ERRORS.csvRead) });
    } finally {
      reading.current = false;
    }
  };
  const imported = (records: readonly ApplicationRecord[]) => {
    setOpen(false);
    backToButton.current = true;
    const ids = records.map(({ id }) => id);
    // Focus goes back to "Import CSV", or to the empty state where they were all there was.
    const undo = async () => {
      const last = onlyThese(ids);
      try {
        await importing?.undo(ids);
      } catch (error) {
        logger.error('Applications: an import wasn’t taken off again', error);
        showToast({ text: withCode(ERRORS.importUndone), undo });
        return;
      }
      if (last) onEmptied();
      else button.current?.focus();
    };
    showToast({ text: importedWords(records.length), undo });
  };
  const sheet =
    importing === undefined ? null : (
      <Sheet
        title="Import applications"
        isOpen={open}
        dismissable={false}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(false);
        }}
      >
        {picked !== undefined && (
          <ImportSheet
            key={picked.pick}
            picked={picked}
            importing={importing}
            onImported={imported}
            present={present}
            onClose={() => {
              setOpen(false);
            }}
            now={now}
          />
        )}
      </Sheet>
    );
  return { choose: (files: FileList | null) => void choose(files), sheet };
}
