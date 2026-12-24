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
 * link-style button, the ground's quieter action beside its white pill; on the panel, a secondary
 * pill. Kept, the brand ground names the job, as nothing else there does; on the panel, the
 * form's own heading names it. What went wrong shows under it with its code, and the button
 * stays, to try again. While the form fills it stays in its place, not pressable.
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
  const pending = save.pressed.is === 'saving';
  const long = useLongWait(pending);
  if (!save.offered) return null;
  if (save.kept) return <Kept job={save.kept} named={surface === 'brand'} focus={save.back} />;
  return (
    <div className={styles['offer']}>
      <Button
        variant={surface === 'brand' ? 'link' : 'secondary'}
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
function Kept({ job, named, focus }: { job: KeptJob; named: boolean; focus: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focus) line.current?.focus();
  }, [focus]);
  return (
    <p role="status" ref={line} tabIndex={-1} className={styles['kept']}>
      {named && job.title !== '' ? `${keptAt(job)}: ${nameOf(job)}.` : keptAt(job)}
      <OpenIt id={job.id} inLine />
    </p>
  );
}

/** Where a kept job stands: "In your applications, at Applied". */
const keptAt = ({ stage }: KeptJob) => `In your applications, at ${STAGE_NAMES[stage]}`;

/** A job by name: its title, and the company where fillfree knew it. */
const nameOf = ({ title, company }: KeptJob) =>
  company === undefined ? title : `${title} at ${company}`;
