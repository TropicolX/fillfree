import { useContext, useEffect, useId, useRef } from 'react';
import { DashboardAddress } from '../../errors/Failure';
import type { Why } from '../../tracker/record';
import { ButtonLink } from '../../ui/components/Button';
import moment from '../../ui/components/moment.module.css';
import type { Speech } from '../../ui/components/SayIt';
import tap from '../../ui/components/tap-card.module.css';
import { payWords } from '../feed/job-words';
import { hrefOf } from '../router';
import { NamedJob } from './NamedJob';
import type { SavedJob, Saving } from './saving';
import styles from './saving.module.css';
import { useFitOf } from './use-fit-of';
import { WhyOnSave } from './WhyOnSave';
import { DOT } from '../../lib/text';

/** What a saved job's page didn't show, said once: "its location or pay". Nothing if it showed all. */
export function missingWords({ company, place, pay }: SavedJob): string | undefined {
  const missing = [
    ...(company === '' ? ['company'] : []),
    ...(place === '' ? ['location'] : []),
    ...(pay === undefined ? ['pay'] : []),
  ];
  const last = missing.pop();
  if (last === undefined) return undefined;
  const all = missing.length === 0 ? last : `${missing.join(', ')} or ${last}`;
  return `fillfree couldn’t find its ${all} on the page.`;
}

/** The tick a line that something's kept starts with, popping in as it comes. */
export function KeptTick() {
  return (
    <span className={`${tap['savedMark'] ?? ''} ${moment['pop'] ?? ''}`}>
      <svg className={tap['check']} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

/**
 * The way to an application's page in the dashboard, in a tab of its own: link-style, or a pill
 * where it's the main way on. `inLine` where it ends a line of words, in that line's type.
 */
export function OpenIt({
  id,
  variant = 'link',
  inLine = false,
}: {
  id: string;
  variant?: 'link' | 'secondary';
  inLine?: boolean;
}) {
  const dashboard = useContext(DashboardAddress);
  return (
    <ButtonLink
      variant={variant}
      inLine={inLine}
      href={`${dashboard}${hrefOf('applications', id)}`}
      target="_blank"
      rel="noreferrer"
    >
      Open it
    </ButtonLink>
  );
}

/**
 * A job just saved from the page beside the panel, in the place of what was there: the line that
 * says so, which takes focus so it's read out, with the way to its page in the dashboard beside
 * it, as a job kept already has; the job as it was read, with its fit score, what its page didn't
 * show, and what drew them to it, in a card of its own. "Skip", or "Done" once they've said
 * something, puts the panel back as it was.
 */
export function JobSaved({
  job,
  fitOf,
  keepWhy,
  speech,
  onDone,
}: {
  job: SavedJob;
  /** The fit of the job an application is for, by its ID; none is shown where it's left out. */
  fitOf?: Saving['fitOf'];
  /** Keeps what drew them to a job on its application, by its ID: whether it did. */
  keepWhy: (id: string, why: Why | undefined) => Promise<boolean>;
  speech?: Speech | undefined;
  onDone: () => void;
}) {
  const said = useRef<HTMLParagraphElement>(null);
  const heading = useId();
  const fit = useFitOf(fitOf, job.id);
  useEffect(() => {
    said.current?.focus();
  }, []);
  const at = [job.company, job.place].filter((part) => part !== '').join(DOT);
  const missing = missingWords(job);
  return (
    <section className={styles['saved']} aria-labelledby={heading} data-depth={1}>
      <div className={styles['savedLine']}>
        <p role="status" ref={said} tabIndex={-1} className={tap['saved']}>
          <KeptTick />
          Saved to your applications.
        </p>
        <OpenIt id={job.id} inLine />
      </div>
      <NamedJob
        id={heading}
        title={job.title}
        lines={[...(at === '' ? [] : [at]), ...(job.pay === undefined ? [] : [payWords(job.pay)])]}
        score={fit?.score}
      />
      {missing !== undefined && <p className={styles['missing']}>{missing}</p>}
      <WhyOnSave keep={(why) => keepWhy(job.id, why)} speech={speech} onDone={onDone} />
    </section>
  );
}
