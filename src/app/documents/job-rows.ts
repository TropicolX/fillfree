import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import type { LetterForAJob } from './letters';
import type { ForAJob } from './tailorings';

/*
 * The rows of the Documents page's "For a job": each job with a tailored resume or a cover letter
 * for the profile shown, once, newest first by whichever of the two was made last.
 */

/** A job under "For a job", and what's made for it. */
export interface JobRow {
  jobId: string;
  /** The job's title and company, as the feed has them now. */
  title: string;
  company: string;
  /** When the last of its resume and its letter was made, in milliseconds. */
  at: number;
  /** Its tailored resume, where it's tailored: with the tailoring, where that's up to date. */
  resume?: { kept?: KeptTailoring };
  /** Whether a letter of theirs is written for it. */
  letter: boolean;
}

export function rowsOf(resumes: readonly ForAJob[], letters: readonly LetterForAJob[]): JobRow[] {
  const rows = new Map<string, JobRow>();
  for (const { jobId, title, company, at, kept } of resumes) {
    const resume = kept === undefined ? {} : { kept };
    rows.set(jobId, { jobId, title, company, at, resume, letter: false });
  }
  for (const { jobId, title, company, at } of letters) {
    const row = rows.get(jobId);
    rows.set(
      jobId,
      row === undefined
        ? { jobId, title, company, at, letter: true }
        : { ...row, at: Math.max(row.at, at), letter: true },
    );
  }
  return [...rows.values()].sort((one, other) => other.at - one.at);
}
