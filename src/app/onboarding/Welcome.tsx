import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Failure } from '../../errors/Failure';
import type { Profile } from '../../profiles/profile';
import { Highlighter, PanelLogo } from '../../ui/components/Brand';
import { Button, ButtonLink } from '../../ui/components/Button';
import { Known } from '../../ui/components/Known';
import { useLongWait } from '../../ui/components/long-wait';
import { useEnterToContinue } from './enter';
import { JobLine } from './JobLine';
import { OwnPaper } from './OwnPaper';
import { RefusedBackup, type Restoring } from './restore';
import { useWholePageDrop } from './resume-file';
import step from './step.module.css';
import styles from './welcome-wall.module.css';

/** Where the newest fillfree is, for a backup made by one newer than this. */
const NEWEST = 'https://fillfree.app';

/**
 * Setup's first screen (SPEC 4.1, screen 1; DESIGN.md section 7, "Setup on their own paper"): what
 * fillfree does, as jobs coming up a line and being filled, and the person's own blank sheet waiting
 * in front. "start applying", or a resume dropped anywhere on it, begins; "restore a backup" puts
 * everything back, each part named as it comes. Enter starts, as the button does.
 */
export function Welcome({
  own,
  onStart,
  onResume,
  onChooseBackup,
  onRestore,
}: {
  /** Their profile, where they've come back with one: else the sheet's blank. */
  own?: Profile | undefined;
  onStart: () => void;
  /** A resume dropped on the page, to start with. */
  onResume: (file: File) => void;
  /** Told as they go to choose a backup's file. */
  onChooseBackup: () => void;
  /** Restores a backup file, telling how far it is, or throws with what to tell the person. */
  onRestore: (file: File, tell: (now: Restoring) => void) => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [restoring, setRestoring] = useState<{ fileName: string; now?: Restoring }>();
  const [problem, setProblem] = useState<{
    words: string;
    code?: string | undefined;
    isNewer: boolean;
  }>();
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const isOver = useWholePageDrop(onResume, restoring === undefined);
  useEnterToContinue(onStart, restoring === undefined);
  const isLong = useLongWait(restoring !== undefined);
  const restore = (files: FileList | null) => {
    const file = files?.[0];
    if (file === undefined) return;
    setRestoring({ fileName: file.name });
    onRestore(file, (now) => {
      setRestoring({ fileName: file.name, now });
    }).catch((error: unknown) => {
      setRestoring(undefined);
      setProblem(
        error instanceof RefusedBackup
          ? { words: error.message, code: error.code, isNewer: error.isNewer }
          : { words: error instanceof Error ? error.message : String(error), isNewer: false },
      );
    });
  };
  const chooser = (words: string, look: 'big' | 'link') => (
    <FileTrigger acceptedFileTypes={['application/json', '.json']} onSelect={restore}>
      <Button
        variant={look === 'big' ? 'primary' : 'link'}
        big
        isPending={restoring !== undefined}
        onPress={onChooseBackup}
      >
        {words}
      </Button>
    </FileTrigger>
  );

  const shown =
    restoring !== undefined && isLong ? 'restoring' : problem === undefined ? 'rest' : 'refused';
  let title: ReactNode;
  let rest: ReactNode;
  if (shown === 'restoring') {
    const now = restoring?.now;
    title = (
      <>
        <span>bringing</span> <span>it all back.</span>
      </>
    );
    rest = (
      <>
        <p className={styles['lead']}>{`From ${restoring?.fileName ?? ''}, on this device.`}</p>
        <div className={styles['bring']}>
          <Known label="Restoring your backup" done={now?.done ?? 0} saying={now?.part} />
          <p className={styles['note']}>{now?.part ?? 'Opening it'}</p>
        </div>
      </>
    );
  } else if (shown === 'refused' && problem !== undefined) {
    title = (
      <>
        <span>that backup</span> <span>didn’t open.</span>
      </>
    );
    rest = (
      <>
        <Failure error={problem} step="onboarding" className={styles['lead']} lowercase />
        <div className={styles['start']}>
          {problem.isNewer ? (
            <>
              <ButtonLink variant="primary" big href={NEWEST} target="_blank">
                update fillfree
              </ButtonLink>
              {chooser('choose another file', 'link')}
            </>
          ) : (
            chooser('choose another file', 'big')
          )}
          <Button variant="link" big onPress={onStart}>
            start fresh
          </Button>
        </div>
      </>
    );
  } else {
    title = (
      <>
        <span>finds the jobs.</span> <span>fills the forms.</span>{' '}
        <span>
          <Highlighter size="setup">all free.</Highlighter>
        </span>
      </>
    );
    rest = (
      <>
        <p className={styles['lead']}>The whole job hunt, in your browser.</p>
        <div className={styles['start']}>
          <Button variant="primary" big onPress={onStart} isDisabled={restoring !== undefined}>
            start applying
          </Button>
          {chooser('restore a backup', 'link')}
        </div>
        <p className={styles['note']}>About 3 minutes. No account, no email.</p>
      </>
    );
  }

  return (
    <div className={`${step['page'] ?? ''} ${styles['page'] ?? ''}`}>
      <header className={styles['header']}>
        <PanelLogo wall />
      </header>
      <JobLine isGoing={shown === 'rest'} />
      <main key={shown} className={styles['hello']}>
        <h1
          ref={heading}
          tabIndex={-1}
          className={`${step['title'] ?? ''} ${styles['lines'] ?? ''}`}
        >
          {title}
        </h1>
        {rest}
      </main>
      <OwnPaper
        className={styles['own']}
        profile={shown === 'restoring' ? restoring?.now?.profile : own}
        isComing={shown === 'restoring' && restoring?.now?.profile === undefined}
        isStill
        isOver={isOver}
        box={
          isOver
            ? { says: 'Let go', also: 'It’s read on this device.' }
            : { says: 'Your resume goes here', also: 'Drop it on this page to begin.' }
        }
      />
    </div>
  );
}
