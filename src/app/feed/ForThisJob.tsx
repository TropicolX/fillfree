import { useEffect, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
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
  /** One of them couldn't be read. */
  isUnread: boolean;
}

/**
 * The line, once both are read; its place held while they are, so what's under it doesn't move.
 * Nothing where neither can be made; where one can't be read, that's said, with the other still there.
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
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let live = true;
    let isUnread = false;
    const unread = (what: string) => (error: unknown) => {
      logger.warn(`Jobs: the way to a job’s ${what} couldn’t be read`, error);
      isUnread = true;
      return undefined;
    };
    void Promise.all([
      tailorings?.wayIn(jobId).catch(unread('resume')),
      letters?.wayIn(jobId).catch(unread('cover letter')),
    ]).then(([resume, letter]) => {
      if (live) setRead({ jobId, resume, letter, isUnread });
    });
    return () => {
      live = false;
    };
  }, [tailorings, letters, jobId, reads]);

  const ways = read?.jobId === jobId ? read : undefined;
  if (ways === undefined) return <p className={className} aria-hidden="true" data-held />;
  const { resume, letter, isUnread } = ways;
  const trouble = isUnread && (
    <Trouble
      error={ERRORS.madeUnread}
      step="jobs"
      onAgain={() => {
        setReads((count) => count + 1);
      }}
    />
  );
  if (resume === undefined && letter === undefined) return trouble || null;
  const links = (
    <p className={className}>
      {resume !== undefined && <a href={hrefOf('documents', jobId)}>{resumeWords(resume)}</a>}
      {resume !== undefined && letter !== undefined && <span aria-hidden="true">{DOT}</span>}
      {letter !== undefined && (
        <a href={hrefOf('documents', jobId, 'letter')}>{letterWords(letter)}</a>
      )}
    </p>
  );
  return (
    <>
      {links}
      {trouble}
    </>
  );
}
