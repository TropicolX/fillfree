import { describe, expect, it } from 'vitest';
import { BankEntry } from './entry';
import { settle } from './settle';

/** A made-up story told without its place, with a fact heard in it and one they confirmed. */
const STORY = (): BankEntry =>
  BankEntry.parse({
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    words: 'I swapped the ferry rota round so nobody worked two nights running.',
    facts: [
      { id: 'f1', text: 'led 4 people', confirmed: false },
      { id: 'f2', text: 'cut overtime by a third', confirmed: false },
    ],
  });

describe('keeping what a one tap question was told', () => {
  it('keeps where a story happened', () => {
    const where = { kind: 'job', name: 'Harbour Ferries' } as const;
    expect(settle(STORY(), { where })).toEqual({ ...STORY(), where });
  });

  it('confirms a fact they said is right, and takes off one they said isn’t', () => {
    expect(settle(STORY(), { fact: 'f1', right: true }).facts).toEqual([
      { id: 'f1', text: 'led 4 people', confirmed: true },
      { id: 'f2', text: 'cut overtime by a third', confirmed: false },
    ]);
    expect(settle(STORY(), { fact: 'f1', right: false }).facts).toEqual([
      { id: 'f2', text: 'cut overtime by a third', confirmed: false },
    ]);
  });

  it('puts the figure they picked in the place of the one that disagreed, confirmed', () => {
    expect(settle(STORY(), { fact: 'f1', text: 'led 6 people' }).facts[0]).toEqual({
      id: 'f1',
      text: 'led 6 people',
      confirmed: true,
    });
  });

  it('changes nothing for a fact that’s gone since', () => {
    expect(settle(STORY(), { fact: 'f9', right: true })).toEqual(STORY());
    expect(settle(STORY(), { fact: 'f9', text: 'led 6 people' })).toEqual(STORY());
  });
});
