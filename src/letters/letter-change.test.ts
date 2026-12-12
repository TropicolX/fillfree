import { describe, expect, it } from 'vitest';
import { DraftChange, LETTER_KIND } from '../writing/draft-change';
import type { KeptLetter, KeptParagraph } from './kept-letters';
import { letterChange, lettersIn } from './letter-change';

const OPENING: KeptParagraph = {
  words: 'I’d like to apply for the Transport Planner role in Leeds.',
  from: { part: 'opening' },
  flags: [],
  written: 'I’d like to apply for the Transport Planner role in Leeds.',
};
const STORY: KeptParagraph = {
  words: 'When a depot flooded, I moved every route to the other two in one night.',
  from: { part: 'story', entry: 'e1', under: { part: 'job', id: 'x1' } },
  flags: [],
  written: 'When a depot flooded, I moved every route to the other two in one night.',
};
const CLOSING: KeptParagraph = {
  words: 'I’d be glad to talk about the role.',
  from: { part: 'closing' },
  flags: [],
  written: 'I’d be glad to talk about the role.',
};

const letter = (paragraphs: KeptParagraph[], more: Partial<KeptLetter> = {}): KeptLetter => ({
  key: 'job-1 p1',
  jobId: 'job-1',
  profileId: 'p1',
  posting: 'a'.repeat(64),
  profile: 10,
  at: 100,
  job: { title: 'Transport Planner', company: 'Practice Studio', place: 'Leeds' },
  frame: {
    date: '12 December 2026',
    to: ['Practice Studio'],
    greeting: 'Dear hiring team at Practice Studio,',
    signOff: 'Kind regards,',
    name: 'Ines Marlow',
  },
  paragraphs,
  planted: [],
  ...more,
});

describe('what they made of a letter, as a change', () => {
  it('is the letter as written and as they left it, under its job and stories', () => {
    const theirs = { ...OPENING, words: '  I’m applying for the planner role.  ' };
    const again = { ...STORY, words: 'I moved every route in one night.' };
    const mine: KeptParagraph = { words: 'I live ten minutes away.', flags: [] };
    const change = letterChange(letter([theirs, STORY, again, mine, CLOSING]));

    expect(change).toEqual({
      profileId: 'p1',
      entryId: null,
      told: ['e1'],
      question: 'Transport Planner at Practice Studio',
      kind: LETTER_KIND,
      theme: null,
      drafted: [OPENING, STORY, STORY, CLOSING].map(({ words }) => words).join('\n\n'),
      filled: [
        'I’m applying for the planner role.',
        STORY.words,
        'I moved every route in one night.',
        'I live ten minutes away.',
        CLOSING.words,
      ].join('\n\n'),
    });
    expect(() =>
      DraftChange.parse({ ...change, id: 'c', createdAt: 1, updatedAt: 1 }),
    ).not.toThrow();
  });

  it('is none where nothing in it was written, or it’s as written', () => {
    const mine: KeptParagraph = { words: 'All my own.', flags: [] };
    expect(letterChange(letter([mine]))).toBeUndefined();
    expect(letterChange(letter([OPENING, STORY, CLOSING]))).toBeUndefined();
    const spaced = { ...STORY, words: `${STORY.words.replace(' ', '\n')}  ` };
    const blank: KeptParagraph = { words: ' ', flags: [] };
    expect(letterChange(letter([OPENING, spaced, blank, CLOSING]))).toBeUndefined();
  });

  it('is none where they’ve left no words, or either side is longer than a change', () => {
    const emptied = [OPENING, STORY].map((one) => ({ ...one, words: '' }));
    expect(letterChange(letter(emptied))).toBeUndefined();
    const long = { ...STORY, words: 'I moved every route. '.repeat(500) };
    expect(letterChange(letter([OPENING, long]))).toBeUndefined();
    const written = { ...STORY, written: 'I moved every route. '.repeat(500).trim() };
    expect(letterChange(letter([OPENING, { ...written, words: 'Short.' }]))).toBeUndefined();
  });

  it('asks of the job alone where it has no company, and keeps to a question’s length', () => {
    const changed = [{ ...OPENING, words: 'Mine.' }];
    const job = { title: 'Transport Planner', company: '', place: '' };
    expect(letterChange(letter(changed, { job }))?.question).toBe('Transport Planner');
    const longest = { title: 'T'.repeat(500), company: 'C'.repeat(500), place: '' };
    expect(letterChange(letter(changed, { job: longest }))?.question).toHaveLength(1_000);
  });
});

describe('their last letters', () => {
  const change = (kind: DraftChange['kind'], filled: string): DraftChange => ({
    id: filled,
    createdAt: 1,
    updatedAt: 1,
    profileId: 'p1',
    entryId: kind === LETTER_KIND ? null : 'e1',
    question: 'Transport Planner at Practice Studio',
    kind,
    theme: null,
    drafted: 'As written.',
    filled,
  });

  it('are the two newest letter changes, as written and as left, and no answer’s', () => {
    const kept = [
      change('a-time-when', 'An answer.'),
      change(LETTER_KIND, 'Newest.'),
      change(LETTER_KIND, 'Next.'),
      change(LETTER_KIND, 'Oldest.'),
    ];
    expect(lettersIn(kept)).toEqual([
      { drafted: 'As written.', filled: 'Newest.' },
      { drafted: 'As written.', filled: 'Next.' },
    ]);
  });
});
