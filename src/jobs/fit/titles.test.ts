import { describe, expect, it } from 'vitest';
import { titleWords } from './asks';
import { manyTitles, sharesOfEach } from './titles';

const TITLES = [
  'Harbour Pilot',
  'Senior Harbour Pilot, Ystad',
  'Pilot Boat Pilot',
  'Senior',
  'Night Cook',
  '',
  'Boatman (Night)',
];
const THEIRS = ['harbour pilot', 'night boatman', 'purser'].map((one) => new Set(one.split(' ')));

describe('the main words of many titles', () => {
  it('are each title’s own, and every word is there once', () => {
    const { words, counts, places } = manyTitles(TITLES);
    expect(words).toEqual(['harbour', 'pilot', 'boat', 'night', 'cook', 'boatman']);
    let from = 0;
    const each = Array.from(counts, (count) => {
      const its = Array.from(places).slice(from, (from += count));
      return its.map((place) => words[place]);
    });
    expect(each).toEqual(TITLES.map(titleWords));
    expect(places).toHaveLength(from);
  });

  it('are measured against someone’s as each title is by itself', () => {
    const shares = sharesOfEach(manyTitles(TITLES), THEIRS);
    const alone = TITLES.map(titleWords).map((words) =>
      Math.max(...THEIRS.map((one) => words.filter((word) => one.has(word)).length / words.length)),
    );
    expect([...shares]).toEqual(alone);
    // A word counts each time it's there, and one with no main words has no share.
    expect([...shares]).toEqual([1, 1, 2 / 3, NaN, 1 / 2, NaN, 1]);
  });

  it('have no share of none', () => {
    expect([...sharesOfEach(manyTitles(['Pilot', 'Senior']), [])]).toEqual([0, NaN]);
    expect(sharesOfEach(manyTitles([]), THEIRS)).toHaveLength(0);
  });
});
