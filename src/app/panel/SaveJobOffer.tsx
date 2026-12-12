import { useEffect, useRef } from 'react';
import { Failure } from '../../errors/Failure';
import type { SiteName } from '../../report/report';
import { Button } from '../../ui/components/Button';
import { OpenIt } from './JobSaved';
import styles from './saving.module.css';
import type { SaveJob } from './use-save-job';

/**
 * "Save this job" beside a job, or "In your applications" with "Open it" where it's kept. On the
 * brand ground (LinkedIn's state) it's the link-style button, the ground's quieter action beside
 * its white pill; on the panel, a secondary pill. What went wrong shows under it with its code,
 * and the button stays, to try again.
 */
export function SaveJobOffer({
  save,
  surface,
  site,
}: {
  save: SaveJob;
  surface: 'brand' | 'panel';
  /** The site the job is on, as a report names it. */
  site?: SiteName | undefined;
}) {
  if (!save.offered) return null;
  if (typeof save.kept === 'string') return <Kept id={save.kept} focus={save.back} />;
  const pending = save.pressed.is === 'saving';
  return (
    <div className={styles['offer']}>
      <Button
        variant={surface === 'brand' ? 'link' : 'secondary'}
        isPending={pending}
        onPress={save.save}
      >
        {pending ? 'Saving…' : 'Save this job'}
      </Button>
      {save.pressed.is === 'failed' && (
        <Failure
          error={save.pressed.error}
          className={styles['unsaved']}
          lowercase={surface === 'brand'}
          step="saving"
          {...(site === undefined ? {} : { site })}
        />
      )}
    </div>
  );
}

/**
 * A job kept already. Back from the job just saved, it takes the focus "Done" had, so the
 * keyboard keeps its place and it's read out.
 */
function Kept({ id, focus }: { id: string; focus: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) line.current?.focus();
  }, [focus]);
  return (
    <p role="status" ref={line} tabIndex={-1} className={styles['kept']}>
      In your applications
      <OpenIt id={id} />
    </p>
  );
}
