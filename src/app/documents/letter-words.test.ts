import { describe, expect, it } from 'vitest';
import type { Offer } from '../../ai/offer';
import { A4, LETTER, type Page } from '../../documents/pages';
import {
  againLandedWords,
  againPriceWords,
  connectWords,
  letterFileNameOf,
  letterSetOf,
  letterTitleOf,
  startFromWords,
  withoutAiWords,
  wordCountOf,
  wordsAfter,
} from './letter-words';

const ANTHROPIC: Offer = {
  id: 'c1',
  ref: { kind: 'anthropic' },
  account: 'Anthropic',
  free: false,
  price: 0.0058,
};

describe('what writing a cover letter’s paragraph again says', () => {
  it('says once what it costs and who pays, as each of their AIs charges', () => {
    expect(againPriceWords(ANTHROPIC)).toBe(
      'Writing a paragraph again costs about 0.6¢ on your Anthropic account.',
    );
    const { price: _price, ...unpriced } = ANTHROPIC;
    expect(againPriceWords(unpriced)).toBe(
      'Your Anthropic account pays for writing a paragraph again.',
    );
    expect(
      againPriceWords({ id: 'c2', ref: { kind: 'chatgpt' }, account: 'ChatGPT', free: true }),
    ).toBe('Writing a paragraph again is free with ChatGPT.');
    expect(
      againPriceWords({
        id: 'c3',
        ref: { kind: 'compatible', host: 'models.example' },
        account: 'your endpoint',
        free: false,
      }),
    ).toBe('Your endpoint may charge for writing a paragraph again.');
  });

  it('names the paragraph that came, for a screen reader', () => {
    expect(againLandedWords(1)).toBe('Paragraph 2 is written again.');
  });
});

describe('why none of their AIs can write a letter', () => {
  it('says a signed-out one is to be connected again, and what to press for each', () => {
    expect(withoutAiWords('signed-out')).toBe(
      'Your AI is signed out. Connect it again and it can write your letter, in your voice.',
    );
    expect(
      (['none-connected', 'signed-out', 'needs-stronger'] as const).map((why) => connectWords(why)),
    ).toEqual(['Connect an AI', 'Connect your AI again', 'Connect another AI']);
  });
});

describe('what a line to start a letter with is from', () => {
  it('says which of theirs, and only the kind where that has no name', () => {
    expect(startFromWords({ of: 'job', name: 'Parcel' })).toBe('From your job at Parcel');
    expect(startFromWords({ of: 'job', name: '' })).toBe('From your job');
    expect(startFromWords({ of: 'project', name: 'Rota' })).toBe('From your project Rota');
    expect(startFromWords({ of: 'story', name: 'Flood' })).toBe('From your story “Flood”');
    expect(startFromWords({ of: 'story', name: '' })).toBe('From your story');
    expect(startFromWords({ of: 'wants' })).toBe('What you want next');
    expect(startFromWords({ of: 'why' })).toBe('What drew you to this job');
  });
});

describe('what a cover letter as it prints says', () => {
  const on = (paper: Page['paper'], count: number): Page[] =>
    Array.from({ length: count }, () => ({ paper, placed: [] }));

  it('counts the words of its paragraphs as a person does', () => {
    expect(wordCountOf(['I plan routes.', '  At  Northwind Freight,\nby night. ', ''])).toBe(8);
    expect(wordCountOf([])).toBe(0);
  });

  it('names its template, paper and pages, and says where it’s long', () => {
    expect(letterSetOf('Plain', on(A4, 1), 312)).toBe('Plain\u00a0· A4\u00a0· 1 page');
    expect(letterSetOf('Banner', on(LETTER, 1), 1)).toBe('Banner\u00a0· Letter\u00a0· 1 page');
    expect(letterSetOf('Plain', on(A4, 1), 401)).toBe(
      'Plain\u00a0· A4\u00a0· 1 page, longer than most',
    );
    expect(letterSetOf('Spacious', on(A4, 2), 380)).toBe(
      'Spacious\u00a0· A4\u00a0· 2 pages, longer than most',
    );
    expect([0, 1, 2].map(wordsAfter)).toEqual(['words', 'word', 'words']);
  });

  it('names its files for them and the employer, without what’s unsaid', () => {
    const title = letterTitleOf('Linnea Haverkamp', ' Practice Studio ');
    expect(title).toBe('Linnea Haverkamp, cover letter, Practice Studio');
    expect(letterFileNameOf(title, 'pdf')).toBe(
      'Linnea Haverkamp, cover letter, Practice Studio.pdf',
    );
    expect(letterTitleOf(undefined, 'Practice Studio')).toBe('Cover letter, Practice Studio');
    expect(letterTitleOf('Linnea Haverkamp', '')).toBe('Linnea Haverkamp, cover letter');
  });
});
