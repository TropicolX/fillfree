import { useState, useSyncExternalStore } from 'react';
import type { Job } from '../../jobs/job';
import type { FitScores, Tally } from './fit-scores';

const NO_SCORES = () => () => undefined;
const NOT_COUNTED = () => 0;

/**
 * How many of these jobs have a score and fit well, once every one is worked out; after that,
 * the last count until the next is in, so more jobs coming in don't blank the line.
 */
export function useTally(scores: FitScores | undefined, jobs: readonly Job[]): Tally | undefined {
  useSyncExternalStore(scores?.subscribe ?? NO_SCORES, scores?.version ?? NOT_COUNTED);
  const [kept, setKept] = useState<Tally>();
  // No jobs is no count to hold on to: the first that come are counted as on opening the page.
  const now = jobs.length === 0 ? undefined : scores?.tally(jobs);
  if (now !== undefined && (now.scored !== kept?.scored || now.strong !== kept.strong)) {
    setKept(now);
  }
  return now ?? kept;
}
