import { useContext, useEffect, useRef, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { DashboardAddress, Failure } from '../../errors/Failure';
import type { Why } from '../../tracker/record';
import { Button, ButtonLink } from '../../ui/components/Button';
import moment from '../../ui/components/moment.module.css';
import type { Speech } from '../../ui/components/SayIt';
import { EmptyState } from '../../ui/components/States';
import tap from '../../ui/components/tap-card.module.css';
import { payWords } from '../feed/job-words';
import { hrefOf } from '../router';
import type { FitHere } from './fit-here';
import { jobHeadline, type HeadCard } from './job-headline';
import type { SavedJob, Saving } from './saving';
import styles from './saving.module.css';
import { useFitOf } from './use-fit-of';
import { Ways } from './Ways';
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
 * The way to an application's page in the dashboard, in a tab of its own: link-style, or the
 * brand card's pill where it's the main way on. `inLine` where it ends a line of words, in that line's type.
 */
export function OpenIt({
  id,
  variant = 'link',
  inLine = false,
}: {
  id: string;
  variant?: 'link' | 'cta';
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
 * The head card for a job just saved (DESIGN 7, "A job on LinkedIn gets the head card, and keeps
 * it"): the job as it was read, with its fit score and what its page didn't show; then that it's
 * kept, with the way to it in the dashboard, and "Undo" where the save made its application. `fit`
 * is undefined while it's worked out.
 */
export function savedCard(
  job: SavedJob,
  fit: FitHere | null | undefined,
  undo: () => Promise<boolean>,
): HeadCard {
  const at = [job.company, job.place].filter((part) => part !== '').join(DOT);
  const lines = [at, job.pay === undefined ? '' : payWords(job.pay)].filter((line) => line !== '');
  return {
    ...jobHeadline(
      job.title,
      lines.length === 0
        ? undefined
        : lines.map((line) => (
            <span key={line} className={styles['savedOf']}>
              {line}
            </span>
          )),
      fit,
    ),
    after: <Saved key="saved" job={job} undo={undo} />,
  };
}

/** How far in a job just saved is, so it comes in from the right and goes back to the left. */
const DEPTH = 1;

/** That it's saved, which takes the focus so it's read out, the way to it, and "Undo". */
function Saved({ job, undo }: { job: SavedJob; undo: () => Promise<boolean> }) {
  const [stays, setStays] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    said.current?.focus();
  }, []);
  const missing = missingWords(job);
  return (
    <>
      {missing !== undefined && (
        <p className={styles['missing']} data-depth={DEPTH}>
          {missing}
        </p>
      )}
      <p role="status" ref={said} tabIndex={-1} className={tap['saved']} data-depth={DEPTH}>
        <KeptTick />
        Saved to your applications.
      </p>
      <Ways depth={DEPTH} links>
        <OpenIt id={job.id} />
        {job.made !== undefined && (
          <Button
            variant="link"
            onPress={() => {
              setStays(false);
              void undo().then((off) => {
                setStays(!off);
              });
            }}
          >
            Undo
          </Button>
        )}
      </Ways>
      {stays && (
        <Failure error={ERRORS.saveNotUndone} className={styles['unsaved']} step="saving" />
      )}
    </>
  );
}

/**
 * A job just saved from a board's page or the page's own menu, in the place of what was there: its
 * head card, and under it what drew them to it. "Skip", or "Done" once they've said something, puts
 * the panel back as it was.
 */
export function JobSaved({
  job,
  fitOf,
  keepWhy,
  speech,
  undo,
  onDone,
}: {
  job: SavedJob;
  /** The fit of the job an application is for, by its ID; none is shown where it's left out. */
  fitOf?: Saving['fitOf'];
  /** Keeps what drew them to a job on its application, by its ID: whether it did. */
  keepWhy: (id: string, why: Why | undefined) => Promise<boolean>;
  speech?: Speech | undefined;
  /** Takes off what the save made, and puts the panel back as it was before it: whether it did. */
  undo: () => Promise<boolean>;
  onDone: () => void;
}) {
  const fit = useFitOf(fitOf, job.id);
  return (
    <>
      <EmptyState turns depth={DEPTH} {...savedCard(job, fit, undo)} />
      <WhyOnSave keep={(why) => keepWhy(job.id, why)} speech={speech} onDone={onDone} />
    </>
  );
}
