import { useEffect, useRef } from 'react';
import { Failure } from '../../errors/Failure';
import type { SiteName } from '../../report/report';
import { STAGE_NAMES } from '../applications/board';
import { Button } from '../../ui/components/Button';
import { useLongWait } from '../../ui/components/long-wait';
import { OpenIt } from './JobSaved';
import styles from './saving.module.css';
import type { KeptJob } from './saving';
import type { SaveJob } from './use-save-job';

/** "Save this job", or "Saving…" once a press has taken a while. */
export function SaveButton({ save, variant }: { save: SaveJob; variant: 'link' | 'secondary' }) {
  const pending = save.pressed.is === 'saving';
  const long = useLongWait(pending);
  // Back from a save undone, it takes the focus "Undo" had: the press that saves it again.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (save.undone) button.current?.focus();
  }, [save.undone]);
  return (
    <Button
      ref={button}
      variant={variant}
      isPending={pending}
      isDisabled={save.held}
      onPress={save.save}
    >
      {long ? 'Saving…' : 'Save this job'}
    </Button>
  );
}

/** What went wrong at a press of "Save this job", with its code. Nothing where nothing did. */
export function Unsaved({ save, site }: { save: SaveJob; site?: SiteName | undefined }) {
  if (save.pressed.is !== 'failed') return null;
  return (
    <Failure
      error={save.pressed.error}
      className={styles['unsaved']}
      step="saving"
      {...(site === undefined ? {} : { site })}
    />
  );
}

/**
 * "Save this job" beside a job's form, or "In your applications, at Applied" with "Open it" where
 * it's kept, its stage as the board names it: a secondary pill under the form's heading, and a link
 * under the log while a card asks. What went wrong shows under it, and the button stays, to try
 * again. While the form fills it stays in its place, not pressable.
 */
export function SaveJobOffer({
  save,
  as = 'pill',
  site,
}: {
  save: SaveJob;
  as?: 'pill' | 'link';
  /** The site the job is on, as a report names it. */
  site?: SiteName | undefined;
}) {
  if (!save.offered) return null;
  if (save.kept) return <Kept job={save.kept} focus={save.back} />;
  return (
    <div className={styles['offer']}>
      <SaveButton save={save} variant={as === 'link' ? 'link' : 'secondary'} />
      <Unsaved save={save} site={site} />
    </div>
  );
}

/**
 * A job kept already. Back from the job just saved, it takes the focus "Skip" or "Done" had, so
 * the keyboard keeps its place and it's read out.
 */
function Kept({ job, focus }: { job: KeptJob; focus: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) line.current?.focus();
  }, [focus]);
  return (
    <p role="status" ref={line} tabIndex={-1} className={styles['kept']}>
      {`In your applications, at ${STAGE_NAMES[job.stage]}`}
      <OpenIt id={job.id} inLine />
    </p>
  );
}
