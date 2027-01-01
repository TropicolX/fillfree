import { describe, expect, it } from 'vitest';
import { shareOf, stemOf, stemsOf, wordsBeyond } from './kept';

/* How much of what they gave a draft still tells (SPEC 4.14), on made-up facts. */

describe('the words that carry a fact', () => {
  it('are each by their stem, without the ones any story has', () => {
    expect([...stemsOf('We didn’t miss it, and the crew’s ramps were drying')]).toEqual([
      'mis',
      'crew',
      'ramp',
      'dri',
    ]);
    expect([...stemsOf('It\x27s 40 of us, and we didn\x27t salt it')]).toEqual(['40', 'salt']);
    expect([...stemsOf('')]).toEqual([]);
  });

  it('are none where they only join a sentence up, however they’re run together', () => {
    const joined = 'There’s no way we’re going, they’ve said he’s here, and I couldn’t, haven’t.';
    expect([...stemsOf(joined)]).toEqual([]);
    expect([...stemsOf(joined.replaceAll('’', '\x27'))]).toEqual([]);
  });

  it('are one word in each of its forms, and never two words that aren’t', () => {
    for (const forms of [
      ['plan', 'plans', 'planned', 'planning'],
      ['ship', 'ships', 'shipped', 'shipping'],
      ['run', 'runs', 'running'],
      ['try', 'tries', 'tried', 'trying'],
      ['carry', 'carries', 'carried', 'carrying'],
      ['note', 'notes', 'noted', 'noting'],
      ['miss', 'misses', 'missed', 'missing'],
      ['focus', 'focused', 'focusing'],
      ['box', 'boxes', 'boxed'],
      ['wash', 'washes', 'washed'],
      ['apology', 'apologies'],
      ['discount', 'discounts', 'discounted', 'discount’s'],
      ['quick', 'quickly'],
      ['install', 'installs', 'installed'],
      ['agree', 'agrees', 'agreed', 'agreeing'],
      ['disagree', 'disagreed'],
      ['succeed', 'succeeds', 'succeeded', 'succeeding'],
      ['speed', 'speeds', 'speeding'],
      ['need', 'needs', 'needed', 'needing'],
      ['customer', 'customers', 'customers’', 'customer’'],
    ])
      expect(new Set(forms.map(stemOf)).size, forms.join(' ')).toBe(1);
    const others =
      'led lies red ring string bed bus early ear used need feed seed fee see sea bee'.split(' ');
    expect(new Set(others.map(stemOf)).size).toBe(others.length);
  });
});

describe('how much of a fact a draft has', () => {
  const fact = 'I salted the ramp and missed my break.';

  it('is all of it, part or none, whatever form its words take', () => {
    expect(shareOf(fact, 'I was salting the ramps, so I’d miss the breaks.')).toBe(1);
    expect(shareOf(fact, 'I put salt on the ramp.')).toBe(0.5);
    expect(shareOf(fact, 'The ferry was late.')).toBe(0);
    expect(shareOf('the crews’ ‘wet’ ramp', 'It was wet, and the crews used the ramp.')).toBe(1);
  });

  it('has a number with a comma or without one, and never half of it', () => {
    expect(shareOf('It cost 1,400 pounds.', 'It cost 1400 pounds.')).toBe(1);
    expect(shareOf('1,400', '400')).toBe(0);
  });

  it('is all of one that says nothing to keep', () => {
    expect(shareOf('It was what it was', 'The ferry was late.')).toBe(1);
  });
});

describe('how many words of a draft are its own', () => {
  const given = 'I salted the ramp and missed my break.';

  it('is those that carry what it says and that nothing they gave has, each once', () => {
    expect(wordsBeyond('I was salting the ramps, so I missed the breaks.', given)).toBe(0);
    expect(wordsBeyond('The ferry was late, and so was the ferry after it.', given)).toBe(2);
    expect(wordsBeyond('', given)).toBe(0);
  });
});
