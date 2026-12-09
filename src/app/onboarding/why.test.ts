import { describe, expect, it } from 'vitest';
import { sentenceOf } from './why';

describe('the answer the why card’s taps make, with no model', () => {
  it('says the taps as one sentence, in the chips’ order', () => {
    expect(sentenceOf(['growth'], '')).toBe('I’m looking for room to grow.');
    expect(sentenceOf(['remote', 'growth'], '')).toBe(
      'I’m looking for room to grow and remote work.',
    );
    expect(sentenceOf(['learning', 'team', 'impact'], '')).toBe(
      'I’m looking for a strong team, work that makes an impact and something new to learn.',
    );
  });

  it('adds their own line after, as a sentence of its own', () => {
    expect(sentenceOf(['team'], 'shipping tools that nurses use every shift')).toBe(
      'I’m looking for a strong team. Shipping tools that nurses use every shift.',
    );
    expect(sentenceOf([], '  I want   to run a small studio one day!  ')).toBe(
      'I want to run a small studio one day!',
    );
  });

  it('says what their mission or impact is about, where the follow-up says it', () => {
    expect(sentenceOf(['growth', 'mission', 'about:health'], '')).toBe(
      'I’m looking for room to grow. I want to work on health care, a mission I believe in.',
    );
    expect(sentenceOf(['impact', 'about:climate'], '')).toBe(
      'I want my work to make an impact on the climate.',
    );
    expect(sentenceOf(['team', 'impact', 'mission', 'about:education'], 'my sister teaches')).toBe(
      'I’m looking for a strong team. I want to make an impact on education, a mission I believe in. My sister teaches.',
    );
    // An area left from a chip they untapped says nothing.
    expect(sentenceOf(['growth', 'about:health'], '')).toBe('I’m looking for room to grow.');
  });

  it('writes nothing they didn’t pick or write', () => {
    expect(sentenceOf([], '')).toBe('');
    expect(sentenceOf(['not-a-chip'], '')).toBe('');
  });
});
