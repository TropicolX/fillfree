import { describe, expect, it } from 'vitest';
import type { Offer } from '../../ai/offer';
import { A4, LETTER, type Page } from '../../documents/pages';
import {
  againLandedWords,
  againPriceWords,
  letterFileNameOf,
  letterSummaryOf,
  letterTitleOf,
  wordCountOf,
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

describe('what a cover letter as it prints says', () => {
  const on = (paper: Page['paper'], count: number): Page[] =>
    Array.from({ length: count }, () => ({ paper, placed: [] }));

  it('counts the words of its paragraphs as a person does', () => {
    expect(wordCountOf(['I plan routes.', '  At  Northwind Freight,\nby night. ', ''])).toBe(8);
    expect(wordCountOf([])).toBe(0);
  });

  it('names its template, paper, pages and words, and says where it’s long', () => {
    expect(letterSummaryOf('Plain', on(A4, 1), 312)).toBe(
      'Plain\u00a0· A4\u00a0· 1 page\u00a0· 312 words',
    );
    expect(letterSummaryOf('Banner', on(LETTER, 1), 1)).toBe(
      'Banner\u00a0· Letter\u00a0· 1 page\u00a0· 1 word',
    );
    expect(letterSummaryOf('Plain', on(A4, 1), 401)).toBe(
      'Plain\u00a0· A4\u00a0· 1 page\u00a0· 401 words, longer than most',
    );
    expect(letterSummaryOf('Spacious', on(A4, 2), 380)).toBe(
      'Spacious\u00a0· A4\u00a0· 2 pages\u00a0· 380 words, longer than most',
    );
    // With no words its page isn't shown, so it isn't counted.
    expect(letterSummaryOf('Plain', on(A4, 1), 0)).toBe('Plain\u00a0· A4\u00a0· 0 words');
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
