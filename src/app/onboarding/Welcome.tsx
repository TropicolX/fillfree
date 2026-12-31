import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { BrandFields } from '../../ui/components/BrandFields';
import { Highlighter, Lockup } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { Failure } from '../../errors/Failure';
import { RefusedBackup } from './restore';
import { at } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { useEnterToContinue } from './enter';
import styles from './welcome.module.css';
import { DOT } from '../../lib/text';

/**
 * Onboarding's first screen (SPEC 4.1, screen 1): DESIGN 8's signature moment 1 on the brand
 * ground. The copy rises in line by line, "again." gets the highlighter, and the drawing rises from
 * the bottom edge: its card first, holding what setup will give fillfree, then the fields from
 * behind it. Enter starts, as the button does.
 */
export function Welcome({
  onStart,
  onChooseBackup,
  onRestore,
  setup,
}: {
  onStart: () => void;
  /** Told as they go to choose a backup's file. */
  onChooseBackup: () => void;
  /** Restores a backup file, or throws with what to tell the person. */
  onRestore: (file: File) => Promise<void>;
  /** What setup will give fillfree, in the drawing's card (DESIGN 7, "So far", on the welcome). */
  setup?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<{ words: string; code?: string | undefined }>();
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEnterToContinue(onStart, !restoring);

  // The headline's two lines, each rising in.
  const line = `${styles['line'] ?? ''} ${moment['up'] ?? ''}`;
  const restore = (files: FileList | null) => {
    const file = files?.[0];
    if (file === undefined) return;
    setProblem(undefined);
    setRestoring(true);
    onRestore(file).catch((error: unknown) => {
      setRestoring(false);
      setProblem(
        error instanceof RefusedBackup
          ? { words: error.message, code: error.code }
          : { words: error instanceof Error ? error.message : String(error) },
      );
    });
  };

  return (
    <div className={styles['welcome']} data-surface="brand">
      <header className={styles['header']}>
        <Lockup />
        <span className={styles['tag']}>{`free${DOT}no account${DOT}your ai`}</span>
      </header>
      <div className={styles['stage']}>
        <main className={styles['main']}>
          <div className={styles['intro']}>
            <h1 ref={heading} tabIndex={-1} className={styles['hero']}>
              <span className={line}>never fill a</span>{' '}
              <span className={line} {...at(1)}>
                job form <Highlighter sweepAt={1}>again.</Highlighter>
              </span>
            </h1>
            <p className={`${styles['lead'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
              fillfree finds the jobs, fills the forms and tracks every reply. Free, with no
              account, on AI you already have.
            </p>
          </div>
          <div className={`${styles['promises'] ?? ''} ${moment['up'] ?? ''}`} {...at(3)}>
            <span>
              <span className={styles['key']}>applies</span> for you.
            </span>
            <span>
              <span className={styles['key']}>sounds</span> like you.
            </span>
            <span>
              <span className={styles['key']}>stays</span> true to you.
            </span>
          </div>
          <div className={`${styles['start'] ?? ''} ${moment['up'] ?? ''}`} {...at(4)}>
            <div className={styles['actions']}>
              <Button variant="cta" onPress={onStart} isDisabled={restoring}>
                start applying
              </Button>
              <FileTrigger acceptedFileTypes={['application/json', '.json']} onSelect={restore}>
                <Button variant="link" isDisabled={restoring} onPress={onChooseBackup}>
                  {restoring ? 'restoring your backup' : 'restore a backup'}
                </Button>
              </FileTrigger>
            </div>
            <span className={styles['note']}>about 3 minutes. no account, no email.</span>
            {problem !== undefined && (
              <Failure error={problem} step="onboarding" className={styles['problem']} lowercase />
            )}
          </div>
        </main>
        <BrandFields>{setup}</BrandFields>
      </div>
    </div>
  );
}
