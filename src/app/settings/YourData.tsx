import { useEffect, useId, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { DATA_LEFT, ERRORS } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';
import { saveFile } from '../../lib/save-file';
import {
  CURRENT_SCHEMA_VERSION,
  ImportError,
  readBackup,
  type ExportFile,
  type ImportProblem,
} from '../../storage/backup';
import { Button } from '../../ui/components/Button';
import { useGlide } from '../../ui/components/Glide';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { keptWhole, Whole } from '../../ui/components/Whole';
import styles from './your-data.module.css';
import { asOne } from '../../lib/text';
import { writtenIn } from '../../lib/written-in';
import { settingsAt } from '../router';
import { SettingsSection } from './SettingsSection';

/** What settings' "Your data" asks of storage. */
export interface DataServices {
  /** Everything fillfree keeps, as one file's contents. Keys and sign-ins are never in it. */
  backUp: () => Promise<ExportFile>;
  /**
   * Replaces everything kept with what a backup holds, or changes nothing and throws an
   * ImportError. Every page then reads what's kept afresh, so it may never come back to here.
   */
  restore: (backup: ExportFile) => Promise<void>;
  /**
   * When the backup just restored was made, for as long as it's still news: on the visit to
   * settings right after it, and nothing once the person has moved on. Asked each time the
   * section is shown, so coming back to it later doesn't say it again.
   */
  restored?: () => string | undefined;
  /**
   * Deletes everything fillfree keeps (SPEC 2.5), keys and sign-ins included, every step even
   * where one fails, and names what couldn't be removed (`deleteAllData`).
   */
  wipe: () => Promise<{ failed: readonly string[] }>;
  /** Opens fillfree's welcome, as after an install, once everything is deleted. */
  startOver: () => void;
}

/** What a file not restored is said with: its words, and a code where it's an error. */
interface Refused {
  words: string;
  code?: string;
}

/**
 * Why a file can't be restored, in a working surface's words. Each says nothing changed. A file
 * that isn't a backup, or comes from a newer fillfree, is theirs to change, so it has no code.
 */
const REFUSED: Readonly<Record<ImportProblem, Refused>> = {
  'not-fillfree': { words: 'That file isn’t a fillfree backup. Nothing changed.' },
  newer: {
    words:
      'That backup comes from a newer fillfree, so nothing changed. Update fillfree, then try again.',
  },
  invalid: ERRORS.backupRead,
};

/** A backup's day, as people write one: "30 November 2026", said as one. */
export const dayOf = (exportedAt: string, locale = writtenIn()): string =>
  asOne(
    new Date(exportedAt).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );

/**
 * A backup's file name, by the day it was made: "fillfree-backup-2026-11-30.json". The day is the
 * person's own, where they are: `exportedAt` is kept in UTC, whose day is the next one for an
 * evening in New York and the last one for a morning in Sydney.
 */
export function backupName({ exportedAt }: Pick<ExportFile, 'exportedAt'>): string {
  const made = new Date(exportedAt);
  const two = (part: number) => String(part).padStart(2, '0');
  const day = `${String(made.getFullYear())}-${two(made.getMonth() + 1)}-${two(made.getDate())}`;
  return `fillfree-backup-${day}.json`;
}

/** How making a backup went: under way, made (by its file's name and size), or not. */
type Made =
  { status: 'making' } | { status: 'made'; name: string; size: number } | { status: 'failed' };

/** A file's size as people say it, "214 kB" or "1.4 MB", said as one. */
const sizeOf = (bytes: number, locale = writtenIn()): string => {
  const big = bytes >= 999_500;
  return asOne(
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: big ? 'megabyte' : 'kilobyte',
      maximumFractionDigits: big ? 1 : 0,
    }).format(Math.max(1, bytes / (big ? 1_000_000 : 1_000))),
  );
};

/**
 * Settings' "Your data" (SPEC 4.13): a backup of everything fillfree keeps, as one file the
 * browser saves, and restoring one. The file is made on this computer and goes nowhere else.
 * Restoring replaces everything, so the file is read first and the person is asked, told when it
 * was made; a file that isn't a backup changes nothing. Deleting everything is asked first, with a
 * backup offered.
 */
export function YourData({
  backUp,
  restore,
  restored,
  wipe,
  startOver,
  isAiSignedOut = false,
  save = saveFile,
  locale,
}: DataServices & {
  /** Whether none of their AIs can be used until they connect one again, as after a restore. */
  isAiSignedOut?: boolean;
  /** Hands the browser the file; a stand-in in tests. */
  save?: (name: string, text: string) => void;
  /** For the backup's day; the browser's own by default. */
  locale?: string;
}) {
  const id = useId();
  // Just restored, and every page read afresh: the title takes the keyboard, so what's said
  // under it is where the person is.
  const restoredFrom = restored?.();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (restoredFrom !== undefined) title.current?.focus();
  }, [restoredFrom]);
  // The backup chosen, kept while its dialog closes, so its words don't change under it.
  const [chosen, setChosen] = useState<ExportFile>();
  const [asking, setAsking] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [refused, setRefused] = useState<Refused>();
  const choose = async (files: FileList | null) => {
    const file = files?.[0];
    if (file === undefined) return;
    setRefused(undefined);
    try {
      const backup = await readBackup(file);
      // Said before asking: there's no point agreeing to a restore that would be refused.
      if (backup.schemaVersion > CURRENT_SCHEMA_VERSION) throw new ImportError('newer', '');
      setChosen(backup);
      setAsking(true);
    } catch (error) {
      setRefused(REFUSED[error instanceof ImportError ? error.problem : 'invalid']);
    }
  };
  const replace = async () => {
    if (chosen === undefined || restoring) return;
    setRestoring(true);
    try {
      await restore(chosen);
    } catch (error) {
      setRefused(REFUSED[error instanceof ImportError ? error.problem : 'invalid']);
      setAsking(false);
    } finally {
      setRestoring(false);
    }
  };
  // "Delete all my data": asked first, then what's left, where a step couldn't be done.
  const [deleting, setDeleting] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [left, setLeft] = useState<readonly string[]>();
  const deleteAll = async () => {
    if (wiping) return;
    setWiping(true);
    try {
      const { failed } = await wipe();
      if (failed.length === 0) {
        startOver();
        return;
      }
      setLeft(failed);
    } catch {
      // Nothing said which: the deletion as a whole couldn't be done.
      setLeft(['Everything fillfree keeps']);
    } finally {
      setWiping(false);
    }
  };
  const [made, setMade] = useState<Made>();
  useGlide();
  const download = async () => {
    if (made?.status === 'making') return;
    setMade({ status: 'making' });
    try {
      const file = await backUp();
      const name = backupName(file);
      const text = JSON.stringify(file);
      save(name, text);
      setMade({ status: 'made', name, size: new Blob([text]).size });
    } catch {
      setMade({ status: 'failed' });
    }
  };
  const said =
    made === undefined || made.status === 'making'
      ? ''
      : made.status === 'made'
        ? `Backup made: ${made.name}, ${sizeOf(made.size, locale)}. Look for it in your browser’s downloads.`
        : ERRORS.backupMade.words;
  const making = { isPending: made?.status === 'making', working: 'Making it' };
  return (
    <SettingsSection
      id={`${id}-title`}
      title="Your data"
      heading={title}
      lead="Everything fillfree knows about you is kept on this computer."
    >
      {restoredFrom !== undefined && (
        <p className={styles['restored']}>
          Restored the backup made on {dayOf(restoredFrom, locale)}.
          {isAiSignedOut && (
            <>
              {' '}
              Your AI is signed out, as a backup has no key or sign-in in it.{' '}
              <a href={settingsAt('ai')}>
                <Whole>Connect it again</Whole>
              </a>
            </>
          )}
        </p>
      )}
      <ul className={styles['list']}>
        <li data-glide data-opens className={styles['row']}>
          <span className={styles['what']}>
            <span id={`${id}-backup`} className={styles['name']}>
              A backup
            </span>
            <span className={styles['line']}>
              Your profile, answers and settings in one file. Keys and <Whole>sign-ins</Whole> are
              never in it.
            </span>
          </span>
          <Button
            variant="secondary"
            aria-describedby={`${id}-backup`}
            {...making}
            onPress={() => void download()}
          >
            Download a backup
          </Button>
          {/* Under the row, across it, and said aloud as it changes. */}
          <div className={styles['result']} data-status={made?.status}>
            <span role="status">{said}</span>
            {made?.status === 'failed' && <ErrorCode error={ERRORS.backupMade} step="settings" />}
          </div>
        </li>
        <li data-glide data-opens className={styles['row']}>
          <span className={styles['what']}>
            <span id={`${id}-restore`} className={styles['name']}>
              Restore a backup
            </span>
            <span className={styles['line']}>
              Replaces everything here with what a backup file holds.
            </span>
          </span>
          <FileTrigger
            acceptedFileTypes={['application/json', '.json']}
            onSelect={(files) => void choose(files)}
          >
            <Button variant="secondary" aria-describedby={`${id}-restore`}>
              Choose a backup
            </Button>
          </FileTrigger>
          {/* Why a file wasn't restored, under the row. */}
          <div className={styles['result']} data-status={refused && 'failed'}>
            <span role="alert">{refused?.words}</span>
            {refused?.code !== undefined && (
              <ErrorCode error={{ code: refused.code }} step="settings" />
            )}
          </div>
        </li>
        <li data-glide data-opens className={styles['row']}>
          <span className={styles['what']}>
            <span id={`${id}-delete`} className={styles['name']}>
              Everything fillfree keeps
            </span>
            <span className={styles['line']}>
              Your profile, answers, jobs and applications, keys and <Whole>sign-ins</Whole>, and
              the sites you allowed. Deleting them can’t be undone.
            </span>
          </span>
          <Button
            variant="secondary"
            destructive
            aria-describedby={`${id}-delete`}
            onPress={() => {
              setLeft(undefined);
              setDeleting(true);
            }}
          >
            Delete all my data
          </Button>
        </li>
      </ul>
      {/* Asked before anything goes, with a backup offered first: none of it comes back. */}
      <Dialog
        title={left === undefined ? 'Delete all your data?' : DATA_LEFT.title}
        isOpen={deleting}
        onOpenChange={(open) => {
          if (!open && !wiping) setDeleting(false);
        }}
      >
        {left === undefined ? (
          <>
            <p>
              fillfree forgets everything it keeps on this computer and signs you out of any AI you
              signed in to. It starts again from the beginning, as if just installed.
            </p>
            <p>
              To keep a copy, download a backup first. Keys and <Whole>sign-ins</Whole> are never in
              it.
            </p>
            <OverlayActions>
              <Button
                variant="primary"
                destructive
                isPending={wiping}
                working="Deleting"
                onPress={() => void deleteAll()}
              >
                Delete everything
              </Button>
              <Button variant="secondary" {...making} onPress={() => void download()}>
                Download a backup
              </Button>
              <Button
                variant="link"
                onPress={() => {
                  if (!wiping) setDeleting(false);
                }}
              >
                Cancel
              </Button>
            </OverlayActions>
          </>
        ) : (
          <>
            <p>{DATA_LEFT.lead}</p>
            <ul className={styles['left']}>
              {left.map((label) => (
                <li key={label}>{keptWhole(label)}</li>
              ))}
            </ul>
            <div className={styles['advice']}>
              <p>{ERRORS.dataLeft.words}</p>
              <ErrorCode error={ERRORS.dataLeft} step="settings" />
            </div>
            <OverlayActions>
              <Button
                variant="primary"
                destructive
                isPending={wiping}
                working="Deleting"
                onPress={() => void deleteAll()}
              >
                Try again
              </Button>
              <Button variant="secondary" onPress={startOver}>
                Start again anyway
              </Button>
            </OverlayActions>
          </>
        )}
      </Dialog>
      {/* Asked before anything goes: what's here now can't be brought back. */}
      <Dialog
        title="Replace everything with this backup?"
        isOpen={asking}
        onOpenChange={(open) => {
          if (!open && !restoring) setAsking(false);
        }}
      >
        {chosen !== undefined && (
          <>
            <p>
              It was made on {dayOf(chosen.exportedAt, locale)}. Your profile, answers and settings
              are replaced by what it holds.
            </p>
            <p>
              Keys and <Whole>sign-ins</Whole> aren’t in a backup, so the ones here stay. To keep
              what’s here now, download a backup of it first.
            </p>
            <OverlayActions>
              <Button
                variant="primary"
                destructive
                isPending={restoring}
                working="Restoring"
                onPress={() => void replace()}
              >
                Replace everything
              </Button>
              <Button
                variant="link"
                onPress={() => {
                  if (!restoring) setAsking(false);
                }}
              >
                Cancel
              </Button>
            </OverlayActions>
          </>
        )}
      </Dialog>
    </SettingsSection>
  );
}
