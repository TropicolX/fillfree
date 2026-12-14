import type { BankEntryInput } from './entry';

/*
 * One entry on each shelf of the answer bank, every field of it set, for a made-up deck officer:
 * what a test that must hold the whole bank (a backup, "delete all my data") keeps.
 */

/** Every field the shelves share, set, under `profileId`, used by the application `usedBy`. */
const full = (profileId: string, usedBy: string) => ({
  profileId,
  label: 'Brought the night ferry in',
  words: 'The radar failed in fog, so I read the buoys aloud and Kofi steered us in.',
  facts: [
    { id: 'fact-1', text: 'brought 212 passengers in', confirmed: true },
    { id: 'fact-2', text: 'twenty minutes late', confirmed: false },
  ],
  taps: ['calm', 'teamwork'],
  when: { start: '2023-11', end: '2023-11' },
  where: { kind: 'job' as const, name: 'Harbour Ferries' },
  questionKinds: ['a-time-when', 'pressure'],
  people: [{ name: 'Kofi', as: 'the helmsman' }],
  exactFigures: true,
  private: true,
  source: 'spoken' as const,
  uses: [{ applicationId: usedBy, at: 5 }],
});

/** The bank's five shelves, one entry each, as they're made. */
export const everyShelf = (profileId: string, usedBy: string): BankEntryInput[] => [
  {
    ...full(profileId, usedBy),
    shelf: 'answers',
    question: 'Are you willing to relocate to Brightwater?',
    words: 'Yes, from March.',
    category: 'relocation',
    standing: { topic: 'moving', choice: 'yes' },
    company: 'Brightwater Ports',
  },
  { ...full(profileId, usedBy), shelf: 'stories' },
  { ...full(profileId, usedBy), shelf: 'how-i-work', label: 'Checklists' },
  { ...full(profileId, usedBy), shelf: 'why', label: 'The night crossings', jobId: 'job-1' },
  { ...full(profileId, usedBy), shelf: 'about-me', label: 'Sea swimming' },
];
