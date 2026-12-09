import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { whatToAsk } from './missing';

/* A made-up person's answer bank, and what each kind of question still needs from them. */

let next = 0;

/** An entry on a shelf, saying something, offered under every profile unless told otherwise. */
function entry(shelf: string, more: Record<string, unknown> = {}): BankEntry {
  next++;
  return BankEntry.parse({
    id: `e${String(next)}`,
    createdAt: next,
    updatedAt: next,
    shelf,
    profileId: null,
    words: 'Two of the crew left in the same month, so I rewrote the tide-chart handover.',
    ...more,
  });
}

const fact = (text: string, confirmed: boolean) => ({ id: `f-${text}`, text, confirmed });
const AT_HARBOUR = { kind: 'job', name: 'Harbour Ferries' };
const asking = { profileId: 'p1' };

describe('asking only what’s missing', () => {
  it('drafts against a full bank, asks one tap where one piece is missing, and opens the card on an empty one', () => {
    const full = entry('stories', {
      where: AT_HARBOUR,
      facts: [fact('trained 3 deckhands', true)],
    });
    const noWhere = entry('stories');

    expect(whatToAsk('a-time-when', [full], asking)).toEqual({ ask: 'nothing', entries: [full] });
    expect(whatToAsk('a-time-when', [noWhere], asking)).toEqual({
      ask: 'one-tap',
      missing: { piece: 'where', entry: noWhere },
    });
    expect(whatToAsk('a-time-when', [], asking)).toEqual({ ask: 'capture', kind: 'a-time-when' });
  });

  it('asks to confirm a fact where none of an entry’s is, and which is right where two disagree', () => {
    const unsure = entry('stories', { where: AT_HARBOUR, facts: [fact('led 4 people', false)] });
    expect(whatToAsk('a-time-when', [unsure], asking)).toEqual({
      ask: 'one-tap',
      missing: { piece: 'fact', entry: unsure, fact: unsure.facts[0] },
    });

    const four = entry('stories', { where: AT_HARBOUR, facts: [fact('led 4 people', true)] });
    const six = entry('stories', { where: AT_HARBOUR, facts: [fact('led 6 people', true)] });
    expect(whatToAsk('a-time-when', [four, six], asking)).toMatchObject({
      ask: 'one-tap',
      missing: { piece: 'which' },
    });
    // Asked even where only one fits the question: the other's figure is still theirs.
    expect(whatToAsk('a-time-when', [four, six], asking, [four])).toMatchObject({
      ask: 'one-tap',
      missing: { piece: 'which' },
    });
  });

  it('uses only what’s offered under this profile and isn’t private', () => {
    const elsewhere = entry('how-i-work', { profileId: 'p2' });
    const kept = entry('how-i-work', { private: true });
    const empty = entry('how-i-work', { words: '' });

    expect(whatToAsk('how-you-work', [elsewhere, kept, empty], asking)).toEqual({
      ask: 'capture',
      kind: 'how-you-work',
    });
    const mine = entry('how-i-work', { profileId: 'p1' });
    expect(whatToAsk('how-you-work', [elsewhere, mine], asking)).toEqual({
      ask: 'nothing',
      entries: [mine],
    });
  });

  it('answers why from what they want next, or this job’s reasons, never another job’s', () => {
    const another = entry('why', { jobId: 'job-2' });
    const thisOne = entry('why', { jobId: 'job-1', words: '', taps: ['the tide charts'] });
    const next = entry('why');

    expect(whatToAsk('why', [another], { ...asking, jobId: 'job-1' })).toEqual({
      ask: 'capture',
      kind: 'why',
    });
    expect(whatToAsk('why', [another, thisOne, next], { ...asking, jobId: 'job-1' })).toEqual({
      ask: 'nothing',
      entries: [thisOne, next],
    });
  });

  it('opens the card for a kind no shelf keeps yet, and leaves sensitive and factual ones to the engine', () => {
    const bank = [entry('about-me')];
    expect(whatToAsk('about-you', bank, asking)).toMatchObject({ ask: 'nothing' });
    expect(whatToAsk('opinion', bank, asking)).toEqual({ ask: 'capture', kind: 'opinion' });
    expect(whatToAsk('skill-check', bank, asking)).toEqual({ ask: 'capture', kind: 'skill-check' });
    expect(whatToAsk('sensitive', bank, asking)).toEqual({ ask: 'not-here' });
    expect(whatToAsk('factual', bank, asking)).toEqual({ ask: 'not-here' });
  });
});
