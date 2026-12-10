import { describe, expect, it } from 'vitest';
import { BankEntry } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { wantsOf } from './tap-facts';

/* What they want next, as an about-you draft is written from it, under the profile in use. */

const pilotage = Profile.parse({ id: 'p2', createdAt: 2, updatedAt: 2, name: 'Pilotage roles' });

/** What they said they want next, kept under a profile or, with null, under every one. */
const said = (id: string, profileId: string | null, words: string, more = {}) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    shelf: 'why',
    jobId: null,
    profileId,
    label: 'What I want next',
    questionKinds: ['what you want next'],
    words,
    source: 'typed',
    ...more,
  });

const everyone = said('why-shared', null, 'Steady harbour work.');
const own = said('why-own', 'p2', 'A pilotage post on a busy estuary.');
const another = said('why-other', 'p1', 'Running the day shifts at a small port.');

describe('wantsOf', () => {
  it('takes the profile’s own answer over the one every profile shares, in any order', () => {
    expect(wantsOf([everyone, own], pilotage)).toBe('A pilotage post on a busy estuary.');
    expect(wantsOf([own, everyone], pilotage)).toBe('A pilotage post on a busy estuary.');
  });

  it('takes the shared one where the profile has none, and never another profile’s', () => {
    expect(wantsOf([another, everyone], pilotage)).toBe('Steady harbour work.');
    expect(wantsOf([another], pilotage)).toBeUndefined();
  });

  it('leaves out one kept private', () => {
    const kept = said('why-private', 'p2', 'Out of the night rota.', { private: true });
    expect(wantsOf([kept, everyone], pilotage)).toBe('Steady harbour work.');
  });
});
