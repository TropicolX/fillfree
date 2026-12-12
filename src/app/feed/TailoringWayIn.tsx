import { useEffect, useId, useState } from 'react';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import { Button, ButtonLink } from '../../ui/components/Button';
import type { Tailorings, WayIn } from '../documents/tailorings';
import { hrefOf } from '../router';
import styles from './fit.module.css';
import { askButton, payWords } from './read-words';

/*
 * The way to a job's resume from its detail, under its fit: what tailoring does, with who pays
 * where their AI would say their lines, and the press that opens the Documents page for the job.
 * With an AI the press is the go-ahead, so the request starts here and the page follows it. Where
 * it was tailored, how many changes are in use, and the way back to it. Nothing where there's
 * nothing to tailor to, as the fit above says why.
 */

/** How a tailoring kept for a job stands: "Tailored for this job: 5 of 7 changes in use." */
export function tailoredWords({ changes, on }: KeptTailoring): string {
  if (changes.length === 0)
    return 'Tailored for this job: it already leads with what this job asks.';
  const inUse = on.filter(Boolean).length;
  const named = changes.length === 1 ? 'change' : 'changes';
  return `Tailored for this job: ${String(inUse)} of ${String(changes.length)} ${named} in use.`;
}

export function TailoringWayIn({ jobId, tailorings }: { jobId: string; tailorings: Tailorings }) {
  const heading = useId();
  const why = useId();
  const [here, setHere] = useState<{ jobId: string; way: WayIn }>();
  useEffect(() => {
    let live = true;
    tailorings.wayIn(jobId).then(
      (way) => {
        if (live && way !== undefined) setHere({ jobId, way });
      },
      // One that can't be read is left out: the detail is whole without it.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [tailorings, jobId]);

  const way = here?.jobId === jobId ? here.way : undefined;
  if (way === undefined) return null;
  const page = hrefOf('documents', jobId);
  const { kept, changed, offer, profileId } = way;
  return (
    <section className={styles['closer']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['heading']}>
        Your resume for this job
      </h3>
      {kept !== undefined ? (
        <>
          <p className={styles['said']}>{tailoredWords(kept)}</p>
          <div>
            <ButtonLink variant="secondary" href={page}>
              Open your resume for this job
            </ButtonLink>
          </div>
        </>
      ) : (
        <>
          {changed && (
            <p className={styles['whence']}>
              Your profile or this posting has changed since you tailored it.
            </p>
          )}
          <p id={why} className={styles['said']}>
            {offer === undefined
              ? 'Leads with what this job asks. You choose each change.'
              : 'Leads with what this job asks, and your AI says your lines in its words. You ' +
                `choose each change. ${payWords(offer)}`}
          </p>
          <div>
            {offer === undefined ? (
              <ButtonLink variant="secondary" href={page} aria-describedby={why}>
                Tailor my resume
              </ButtonLink>
            ) : (
              <Button
                variant="secondary"
                aria-describedby={why}
                onPress={() => {
                  // The page follows the request and says how it ends, so it's let go here.
                  void tailorings.ask(jobId, profileId, offer).catch(() => undefined);
                  location.hash = page;
                }}
              >
                {askButton(offer, 'Tailor my resume')}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
