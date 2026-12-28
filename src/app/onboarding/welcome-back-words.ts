import type { Restored } from './restore';

/** What each is called, those that took them the most to make first. */
const CALLED: readonly { of: keyof Restored; label: string }[] = [
  { of: 'applications', label: 'Applications' },
  { of: 'answers', label: 'Answers' },
  { of: 'stories', label: 'Stories' },
  { of: 'documents', label: 'Documents' },
  { of: 'jobs', label: 'Jobs' },
];

/** What a backup brought back, a row each: none for what it hadn't any of. */
export const broughtBack = (restored: Restored): { label: string; count: number }[] =>
  CALLED.map(({ of, label }) => ({ label, count: restored[of] })).filter(({ count }) => count > 0);
