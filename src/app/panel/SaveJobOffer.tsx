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

/**
 * "Save this job" beside a job, or "In your applications, at Applied" with "Open it" where it's
 * kept, its stage as the board names it. On the brand ground (LinkedIn's state) it's the
 * link-style button, the ground's quieter action beside its white pill, and kept, nothing: the job
 * has its own place there (`KeptHere`). On the panel it's a secondary pill, under the form's
 * heading, and a link under the log while a card asks. What went wrong shows under it with its
 * code, and the button stays, to try again. While the form fills it stays in its place, not
 * pressable.
 */
export function SaveJobOffer({
  save,
  surface,
  as = surface === 'brand' ? 'link' : 'pill',
  site,
}: {
  save: SaveJob;
  surface: 'brand' | 'panel';
  as?: 'pill' | 'link';
  /** The site the job is on, as a report names it. */
  site?: SiteName | undefined;
}) {
  const pending = save.pressed.is === 'saving';
  const long = useLongWait(pending);
  // Back from a save undone, it takes the focus "Undo" had: the press that saves it again.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (save.undone) button.current?.focus();
  }, [save.undone]);
  if (!save.offered) return null;
  if (save.kept) {
    return surface === 'brand' ? null : <Kept job={save.kept} focus={save.back} />;
  }
  return (
    <div className={styles['offer']}>
      <Button
        ref={button}
        variant={as === 'link' ? 'link' : 'secondary'}
        isPending={pending}
        isDisabled={save.held}
        onPress={save.save}
      >
        {long ? 'Saving…' : 'Save this job'}
      </Button>
      {save.pressed.is === 'failed' && (
        <Failure
          error={save.pressed.error}
          className={styles['unsaved']}
          step="saving"
          {...(site === undefined ? {} : { site })}
        />
      )}
    </div>
  );
}

/**
 * A job kept already. Back from the job just saved, it takes the focus "Skip" or "Done" had, so
 * the keyboard keeps its place and it's read out.
 */
export function Kept({ job, focus }: { job: KeptJob; focus: boolean }) {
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
