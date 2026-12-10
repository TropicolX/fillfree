import { describe, expect, it } from 'vitest';
import { draftFrom, draftLine } from './draft-lines';
import type { Draft } from './seen';

/* What a question's card says about the draft in its box (DESIGN 6, "A draft on the question's card"). */

const draft = (more: Partial<Draft> = {}): Draft => ({
  id: 'e5',
  from: { id: 'story-7', name: 'Swapped the ferry rota', shelf: 'stories' },
  state: 'written',
  words: 'I swapped the ferry rota round.',
  broken: [],
  ...more,
});

/** A draft from a line of the resume, its name the job as the resume has it. */
const resumed = (more: Partial<Draft> = {}): Draft =>
  draft({
    from: { id: 'resume:0', name: 'Deck officer at Harbour Ferries', shelf: 'stories' },
    ...more,
  });

describe('the lines about a draft', () => {
  it('say what a draft from the bank is written from, over and under its box', () => {
    expect(draftLine(draft({ state: 'writing' }))).toBe('Writing it from your story…');
    expect(draftLine(draft())).toBe('Your AI wrote this. Change anything before you fill it in.');
    expect(draftFrom(draft())).toBe('From your story: Swapped the ferry rota.');
    const note = draft({ from: { id: 'how-1', name: '', shelf: 'how-i-work' }, state: 'own' });
    expect(draftLine(note)).toBe(
      'What you told me is in the box. Change it, or fill it in as it is.',
    );
    expect(draftFrom(note)).toBe('From what you told me.');
  });

  it('say a draft from the resume is one, naming the job and that telling more would help', () => {
    expect(draftLine(resumed({ state: 'waiting' }))).toBe('Writing it from your resume…');
    expect(draftLine(resumed({ state: 'writing' }))).toBe('Writing it from your resume…');
    expect(draftLine(resumed())).toBe('Your AI wrote this. Change anything before you fill it in.');
    expect(draftFrom(resumed())).toBe(
      'From your resume: Deck officer at Harbour Ferries. Telling me more would make it stronger.',
    );
    // "Not true" puts the line itself in the box.
    expect(draftLine(resumed({ state: 'own' }))).toBe(
      'The line from your resume is in the box. Change it, or fill it in as it is.',
    );
  });

  it('say why no draft from the resume came, with nothing under the box', () => {
    const none = resumed({ state: 'unanswered', words: '' });
    expect(draftLine(none)).toBe('Your resume doesn’t say enough for this one.');
    expect(draftFrom(none)).toBe('');
    const failed = resumed({ state: 'failed', words: '' });
    expect(draftLine(failed)).toBe('Your AI didn’t answer. Write it in the box, or try again.');
    expect(draftFrom(failed)).toBe('');
  });
});
