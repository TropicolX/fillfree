import { useEffect, useId, useState } from 'react';
import type { KeptLetter } from '../../letters/kept-letters';
import { logger } from '../../lib/logger';
import { Button, ButtonLink } from '../../ui/components/Button';
import { wordCountOf } from '../documents/letter-words';
import type { Letters, LetterWayIn as WayIn } from '../documents/letters';
import { hrefOf } from '../router';
import styles from './fit.module.css';
import { askButton, payWords } from './read-words';

/*
 * The way to a job's cover letter from its detail, under the way to its resume: whether its
 * posting asks for one; what writing it does, with who pays where their AI would write it; and the
 * press that opens the letter's page. With an AI the press is the go-ahead, so the request starts
 * here and the page follows it. Where one was written, how long it is and the way back to it.
 * Nothing where there's nothing to write to, as the fit above says why.
 */

/** "Written for this job, 312 words.": none where it has no words of its own yet. */
export function writtenWords({ paragraphs }: KeptLetter): string | undefined {
  const count = wordCountOf(paragraphs.map(({ words }) => words));
  if (count === 0) return undefined;
  return `Written for this job, ${String(count)} ${count === 1 ? 'word' : 'words'}.`;
}

export function LetterWayIn({ jobId, letters }: { jobId: string; letters: Letters }) {
  const heading = useId();
  const why = useId();
  const [here, setHere] = useState<{ jobId: string; way: WayIn }>();
  useEffect(() => {
    let live = true;
    letters.wayIn(jobId).then(
      (way) => {
        if (live && way !== undefined) setHere({ jobId, way });
      },
      // One that can't be read is left out: the detail is whole without it.
      (error: unknown) => {
        logger.warn('Jobs: the way to a job’s cover letter couldn’t be read', error);
      },
    );
    return () => {
      live = false;
    };
  }, [letters, jobId]);

  const way = here?.jobId === jobId ? here.way : undefined;
  if (way === undefined) return null;
  const page = hrefOf('documents', jobId, 'letter');
  const { kept, offer, profileId, asked } = way;
  const written = kept === undefined ? undefined : writtenWords(kept);
  return (
    <section className={styles['closer']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['heading']}>
        Your cover letter for this job
      </h3>
      {asked && <p className={styles['said']}>Its posting asks for one.</p>}
      {written !== undefined ? (
        <>
          <p className={styles['said']}>{written}</p>
          <div>
            <ButtonLink variant="secondary" href={page}>
              Open your cover letter
            </ButtonLink>
          </div>
        </>
      ) : (
        <>
          <p id={why} className={styles['said']}>
            {offer === undefined
              ? 'Write it yourself, set as your resume is.'
              : 'Written from your stories, in your voice, about what this job asks. You change ' +
                `any word. ${payWords(offer)}`}
          </p>
          <div>
            {offer === undefined ? (
              <ButtonLink variant="secondary" href={page} aria-describedby={why}>
                Write my cover letter
              </ButtonLink>
            ) : (
              <Button
                variant="secondary"
                aria-describedby={why}
                onPress={() => {
                  // The page follows the request and says how it ends, so it's let go here.
                  void letters.write(jobId, profileId, offer).catch(() => undefined);
                  location.hash = page;
                }}
              >
                {askButton(offer, 'Write my cover letter')}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
