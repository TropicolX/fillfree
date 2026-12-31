import type { Restored } from './restore';

/** What each is called, those that took them the most to make first. */
const CALLED: readonly { of: keyof Restored; label: string }[] = [
  { of: 'applications', label: 'Applications' },
  { of: 'answers', label: 'Answers' },
  { of: 'stories', label: 'Stories' },
  { of: 'documents', label: 'Documents' },
  { of: 'jobs', label: 'Jobs' },
];

/**
 * What a backup brought back, a row each: none for what it hadn't any of, nor for the jobs it had
 * where the job board's have a row of their own.
 */
export const broughtBack = (
  restored: Restored,
  hasBoard = false,
): { label: string; count: number }[] =>
  CALLED.filter(({ of }) => !hasBoard || of !== 'jobs')
    .map(({ of, label }) => ({ label, count: restored[of] }))
    .filter(({ count }) => count > 0);
