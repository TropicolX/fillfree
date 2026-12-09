import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { asksFor } from './asks';
import type { QuestionKind } from './kind-names';

/* An application's questions, and what each asks of a made-up person. */

const asking = { profileId: 'p1' };

/** Questions of these kinds, each answered by any of the entries. */
const of = (kinds: readonly QuestionKind[], fits: readonly BankEntry[] = []) =>
  kinds.map((kind) => ({ kind, fits }));

const howIWork = (more: Record<string, unknown>) =>
  BankEntry.parse({
    id: 'e1',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'how-i-work',
    profileId: null,
    ...more,
  });

describe('one capture an application', () => {
  it('opens one card for three uncovered questions, and leaves the rest for the person', () => {
    expect(asksFor(of(['a-time-when', 'opinion', 'how-you-work']), [], asking, [])).toEqual([
      { ask: 'capture', kind: 'a-time-when' },
      { ask: 'left', kind: 'opinion', why: 'one-a-time' },
      { ask: 'left', kind: 'how-you-work', why: 'one-a-time' },
    ]);
  });

  it('opens none for a kind they said not to ask about again, and the next uncovered one gets it', () => {
    expect(asksFor(of(['a-time-when', 'opinion']), [], asking, ['a-time-when'])).toEqual([
      { ask: 'left', kind: 'a-time-when', why: 'not-asked' },
      { ask: 'capture', kind: 'opinion' },
    ]);
  });

  it('drafts from a card left half done: its taps say enough', () => {
    const half = howIWork({ taps: ['pairing first'] });
    expect(asksFor(of(['how-you-work', 'opinion'], [half]), [half], asking, [])).toEqual([
      { ask: 'nothing', entries: [half] },
      { ask: 'capture', kind: 'opinion' },
    ]);
  });
});
