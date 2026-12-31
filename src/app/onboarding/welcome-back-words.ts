import type { Connection } from '../../ai/connection';
import { PROVIDERS } from '../../ai/providers';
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

/**
 * Whether an AI of theirs has to be connected again: a backup has no keys and no sign-ins in it, but
 * one that runs on their computer is back whole.
 */
export const hasToReconnect = (connections: readonly Pick<Connection, 'kind'>[]): boolean =>
  connections.some(({ kind }) => !PROVIDERS[kind].local);
