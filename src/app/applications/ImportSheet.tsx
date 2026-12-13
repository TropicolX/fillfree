import { useContext, useEffect, useId, useMemo, useState } from 'react';
import { Failure, ShownAt } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import { STAGES, type ApplicationRecord, type Stage } from '../../tracker/record';
import type { FromFile } from '../../tracker/records-repository';
import { Button } from '../../ui/components/Button';
import { OverlayActions } from '../../ui/components/Overlay';
import { Select } from '../../ui/components/Select';
import { dayWords, STAGE_NAMES } from './board';
import {
  applicationsIn,
  type Columns,
  columnsFor,
  countLine,
  importWords,
  type Part,
  PARTS,
} from './csv-import';
import type { Table } from './csv-table';
import styles from './import-applications.module.css';

/** Importing applications from a CSV, and taking them off again with "Undo". */
export interface Importing {
  /** Which of these links are jobs already kept, or an earlier one's in the list. */
  kept: (addresses: readonly (string | undefined)[]) => Promise<boolean[]>;
  /** Adds them, leaving out jobs already kept; rejects, adding none, where they can't be kept. */
  add: (applications: readonly FromFile[]) => Promise<ApplicationRecord[]>;
  /** Takes them off the board; rejects where it can't. */
  undo: (ids: readonly string[]) => Promise<void>;
}

/** A file read as a table, by its name, and which pick it was. */
export interface Picked {
  name: string;
  table: Table;
  pick: number;
}

/** Each part's name in the sheet. */
const PART_NAMES: Record<Part, string> = {
  title: 'Job title',
  company: 'Company',
  applied: 'Applied on',
  link: 'Link',
  notes: 'Notes',
};

const NONE = 'none';
const STAGE_OPTIONS = STAGES.map((id) => ({ id, label: STAGE_NAMES[id] }));

/** The sheet's choices for a file, the rows they make, and the import. */
export function ImportSheet({
  picked: { name, table },
  importing,
  onImported,
  present,
  onClose,
  now,
}: {
  picked: Picked;
  importing: Importing;
  onImported: (records: readonly ApplicationRecord[]) => void;
  /** Told it's shown, and once it's gone. */
  present: (up: boolean) => void;
  onClose: () => void;
  now: () => number;
}) {
  useEffect(() => {
    present(true);
    return () => {
      present(false);
    };
  }, [present]);
  const id = useId();
  const at = useContext(ShownAt);
  const [columns, setColumns] = useState<Columns>(() => columnsFor(table.columns));
  const [stage, setStage] = useState<Stage>('applied');
  const [today] = useState(now);
  const { applications, untitled } = useMemo(
    () => applicationsIn(table, { columns, stage }, today),
    [table, columns, stage, today],
  );
  // Which are jobs kept already, read again as the links the rows give change.
  const addresses = useMemo(() => applications.map(({ address }) => address), [applications]);
  const said = JSON.stringify(addresses);
  const [kept, setKept] = useState<{ said: string; kept: boolean[] }>();
  useEffect(() => {
    let gone = false;
    importing.kept(addresses).then(
      (found) => {
        if (!gone) setKept({ said: JSON.stringify(addresses), kept: found });
      },
      (error: unknown) => {
        // Not known, so not said: the import leaves them out all the same.
        logger.error('Applications: the applications kept weren’t read for an import', error);
        if (!gone) setKept({ said: JSON.stringify(addresses), kept: [] });
      },
    );
    return () => {
      gone = true;
    };
  }, [importing, addresses]);
  const known = kept?.said === said ? kept.kept : undefined;
  const adding = applications.filter((_, index) => known?.[index] !== true);
  const titled = columns.title !== undefined;
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setRunning(true);
    setFailed(false);
    try {
      onImported(await importing.add(applications));
    } catch (error) {
      logger.error('Applications: the applications from a CSV weren’t kept', error);
      setFailed(true);
    } finally {
      setRunning(false);
    }
  };
  // Each column by its name and its first value, so it's known by what it holds.
  const options = table.columns.map((column, index) => {
    const first = table.rows.find((row) => (row[index] ?? '').trim() !== '')?.[index]?.trim();
    return { id: String(index), label: first === undefined ? column : `${column}: ${first}` };
  });
  const choose = (part: Part, chosen: string) => {
    const index = chosen === NONE ? undefined : Number(chosen);
    setColumns((was) => {
      // A column for one part at most: one chosen here leaves the part that had it.
      const next: Columns = {};
      for (const other of PARTS) {
        const column = was[other];
        if (other !== part && column !== undefined && column !== index) next[other] = column;
      }
      if (index !== undefined) next[part] = index;
      return next;
    });
  };
  const rows = table.rows.length;
  return (
    <div className={styles['body']}>
      <p className={styles['file']}>
        From {name}: {rows.toLocaleString()} row{rows === 1 ? '' : 's'}.
      </p>
      <section className={styles['part']} aria-labelledby={`${id}-columns`}>
        <h3 id={`${id}-columns`} className={styles['heading']}>
          Your columns
        </h3>
        <div className={styles['choices']}>
          {PARTS.map((part) => (
            <div key={part} className={styles['choice']}>
              <span id={`${id}-${part}`} className={styles['name']}>
                {PART_NAMES[part]}
              </span>
              <Select
                aria-labelledby={`${id}-${part}`}
                options={
                  part === 'title' ? options : [...options, { id: NONE, label: 'Not in this file' }]
                }
                value={
                  columns[part] === undefined
                    ? part === 'title'
                      ? null
                      : NONE
                    : String(columns[part])
                }
                placeholder="Choose a column"
                isDisabled={running}
                onChange={(chosen) => {
                  if (typeof chosen === 'string') choose(part, chosen);
                }}
              />
            </div>
          ))}
          <div className={styles['choice']}>
            <span id={`${id}-stage`} className={styles['name']}>
              Every application goes to
            </span>
            <Select
              aria-labelledby={`${id}-stage`}
              options={STAGE_OPTIONS}
              value={stage}
              isDisabled={running}
              onChange={(chosen) => {
                const next = STAGES.find((each) => each === chosen);
                if (next !== undefined) setStage(next);
              }}
            />
          </div>
        </div>
      </section>
      {titled && adding.length > 0 && (
        <section className={styles['part']} aria-labelledby={`${id}-first`}>
          <h3 id={`${id}-first`} className={styles['heading']}>
            First rows
          </h3>
          <ul className={styles['rows']}>
            {adding.slice(0, 3).map((application, index) => (
              <li key={index} className={styles['row']}>
                <span className={styles['words']}>
                  <span className={styles['title']}>{application.title}</span>
                  <span className={styles['meta']}>
                    {[
                      application.company,
                      dayWords(
                        {
                          day:
                            application.sentAt === undefined
                              ? { sent: false, at: today, imported: true }
                              : { sent: true, at: application.sentAt },
                        },
                        today,
                      ),
                    ]
                      .filter((part) => part !== undefined)
                      .join(' · ')}
                  </span>
                </span>
                <span className={styles['stage']}>{STAGE_NAMES[application.stage]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* The count and the buttons stay in view while the choices scroll under them. */}
      <div className={styles['footer']}>
        <p className={styles['count']} aria-live="polite">
          {known === undefined && titled
            ? ''
            : countLine({
                adding: adding.length,
                already: applications.length - adding.length,
                untitled,
                titled,
              })}
        </p>
        {failed && <Failure error={ERRORS.importUnkept} className={styles['problem']} {...at} />}
        <OverlayActions>
          <Button
            variant="primary"
            isDisabled={running || !titled || known === undefined || adding.length === 0}
            onPress={() => void run()}
          >
            {importWords(titled ? adding.length : 0)}
          </Button>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
        </OverlayActions>
      </div>
    </div>
  );
}
