import { useId } from 'react';
import { FitView } from '../feed/FitView';
import type { FitHere } from './fit-here';
import { NamedJob } from './NamedJob';
import { Kept } from './SaveJobOffer';
import type { KeptJob } from './saving';
import styles from './saving.module.css';

/**
 * A job they've saved, open beside the panel where fillfree reads only when asked (DESIGN 7, "A
 * kept job has its own place, with its fit"): where it stands, with the way to it, its name, and how
 * they fit it, all from what's kept of it. An application begun by an answer has no listing, so
 * there it's where it stands alone. Back from the job just saved, that line takes the focus.
 */
export function KeptHere({
  job,
  fit,
  focus,
}: {
  job: KeptJob;
  fit?: FitHere | undefined;
  focus: boolean;
}) {
  const heading = useId();
  const stands = <Kept job={job} focus={focus} />;
  if (job.title === '') return stands;
  return (
    <article className={styles['keptHere']} aria-labelledby={heading} data-glide="kept">
      <div className={styles['keptJob']}>
        {stands}
        <NamedJob
          id={heading}
          title={job.title}
          lines={job.company === undefined ? [] : [job.company]}
          score={fit?.score}
        />
      </div>
      {fit !== undefined && <FitView fit={fit} named={fit.named} />}
    </article>
  );
}
