import { describe, expect, it } from 'vitest';
import type { Offer } from '../../ai/offer';
import { askButton, askWords, centsOf, payWords, plantedWords } from './read-words';

const ANTHROPIC: Offer = {
  id: 'c1',
  ref: { kind: 'anthropic' },
  account: 'Anthropic',
  free: false,
  price: 0.0405,
};
const CHATGPT: Offer = { id: 'c2', ref: { kind: 'chatgpt' }, account: 'ChatGPT', free: true };
const ENDPOINT: Offer = {
  id: 'c3',
  ref: { kind: 'compatible', host: 'models.example' },
  account: 'your endpoint',
  free: false,
};

describe('what asking for a closer read says', () => {
  it('says a price in cents to a tenth, never under, and never as nothing', () => {
    expect(centsOf(0.0405)).toBe('4.1');
    expect(centsOf(0.04)).toBe('4');
    expect(centsOf(0.0411)).toBe('4.2');
    expect(centsOf(0.123)).toBe('12.3');
    expect(centsOf(0.000_01)).toBe('0.1');
  });

  it('puts the price on the button where it’s known, and only the word where it isn’t', () => {
    expect(askButton(ANTHROPIC)).toBe('Ask, about 4.1¢');
    expect(askButton(ANTHROPIC, 'Try again')).toBe('Try again, about 4.1¢');
    expect(askButton(CHATGPT)).toBe('Ask');
    expect(askButton(ENDPOINT, 'Ask again')).toBe('Ask again');
  });

  it('says who pays, before anything is sent', () => {
    expect(payWords(ANTHROPIC)).toBe('Your Anthropic account pays for it.');
    expect(payWords(CHATGPT)).toBe('It’s free with ChatGPT.');
    expect(payWords(ENDPOINT)).toBe('Your endpoint may charge for it.');
  });

  it('says what asking does, with the profile named where more than one is kept', () => {
    expect(askWords(ANTHROPIC)).toBe(
      'Your AI reads the posting and your profile and says how you fit, in its own words. ' +
        'Your Anthropic account pays for it.',
    );
    expect(askWords(CHATGPT, 'Pilotage roles')).toBe(
      'Your AI reads the posting and Pilotage roles and says how you fit, in its own words. ' +
        'It’s free with ChatGPT.',
    );
  });

  it('says a line in the posting written for an AI wasn’t followed, one or more', () => {
    expect(plantedWords(1)).toBe(
      'A line in the posting is written for an AI. fillfree didn’t follow it:',
    );
    expect(plantedWords(2)).toBe(
      'Lines in the posting are written for an AI. fillfree didn’t follow them:',
    );
  });

  it('says it won’t follow them where nothing has gone to their AI yet', () => {
    expect(plantedWords(1, { read: false })).toBe(
      'A line in the posting is written for an AI. fillfree won’t follow it:',
    );
    expect(plantedWords(2, { read: false })).toBe(
      'Lines in the posting are written for an AI. fillfree won’t follow them:',
    );
  });

  it('names the page where they’re in an application form’s own words', () => {
    expect(plantedWords(1, { on: 'page' })).toBe(
      'A line on this page is written for an AI. fillfree won’t follow it:',
    );
    expect(plantedWords(3, { on: 'page' })).toBe(
      'Lines on this page are written for an AI. fillfree won’t follow them:',
    );
  });
});
