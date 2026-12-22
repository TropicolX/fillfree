import { useEffect, useState } from 'react';
import { logger } from '../../lib/logger';
import { DOT } from '../../lib/text';
import { wordCountOf } from '../documents/letter-words';
import type { Letters, LetterWayIn } from '../documents/letters';
import type { Tailorings, WayIn as TailoringWayIn } from '../documents/tailorings';
import { hrefOf } from '../router';

/*
 * What to make for a job before applying to it, under its ways (DESIGN 7, "Heads that step back
 * once learned"): its resume and its cover letter, each a link to its own page that says where it
 * stands once begun. The page says what making it does, and asks before an AI of theirs is used.
 */

/** The link to a job's resume: "Resume tailored" once it is, kept up to date. */
export function resumeWords({ kept, changed }: TailoringWayIn): string {
  if (kept !== undefined) return 'Resume tailored';
  return changed ? 'Tailor my resume again' : 'Tailor my resume';
}

/** The link to a job's letter: "Letter started" once it has words of its own. */
export function letterWords({ kept, asked }: LetterWayIn): string {
  const words = kept === undefined ? 0 : wordCountOf(kept.paragraphs.map(({ words }) => words));
  if (words > 0) return 'Letter started';
  return asked ? 'Write the cover letter it asks for' : 'Write my cover letter';
}

interface Ways {
  jobId: string;
  resume: TailoringWayIn | undefined;
  letter: LetterWayIn | undefined;
}

/**
 * The line, once both are read; its place held while they are, so what's under it doesn't move.
 * Nothing where neither can be made.
 */
export function ForThisJob({
  jobId,
  tailorings,
  letters,
  className,
}: {
  jobId: string;
  /** Read for where each stands only: a press opens its page, which asks before an AI is used. */
  tailorings: Pick<Tailorings, 'wayIn'> | undefined;
  letters: Pick<Letters, 'wayIn'> | undefined;
  className?: string | undefined;
}) {
  const [read, setRead] = useState<Ways>();
  useEffect(() => {
    let live = true;
    void Promise.all([
      // One that can't be read is left out: the job is whole without it.
      tailorings?.wayIn(jobId).catch((error: unknown) => {
        logger.warn('Jobs: the way to a job’s resume couldn’t be read', error);
        return undefined;
      }),
      letters?.wayIn(jobId).catch((error: unknown) => {
        logger.warn('Jobs: the way to a job’s cover letter couldn’t be read', error);
        return undefined;
      }),
    ]).then(([resume, letter]) => {
      if (live) setRead({ jobId, resume, letter });
    });
    return () => {
      live = false;
    };
  }, [tailorings, letters, jobId]);

  const ways = read?.jobId === jobId ? read : undefined;
  if (ways === undefined) return <p className={className} aria-hidden="true" data-held />;
  const { resume, letter } = ways;
  if (resume === undefined && letter === undefined) return null;
  return (
    <p className={className}>
      {resume !== undefined && <a href={hrefOf('documents', jobId)}>{resumeWords(resume)}</a>}
      {resume !== undefined && letter !== undefined && <span aria-hidden="true">{DOT}</span>}
      {letter !== undefined && (
        <a href={hrefOf('documents', jobId, 'letter')}>{letterWords(letter)}</a>
      )}
    </p>
  );
}
