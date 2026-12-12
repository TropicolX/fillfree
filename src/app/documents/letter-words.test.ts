import { describe, expect, it } from 'vitest';
import type { Offer } from '../../ai/offer';
import { againLandedWords, againPriceWords } from './letter-words';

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
