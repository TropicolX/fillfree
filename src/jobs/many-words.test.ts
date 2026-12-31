import { describe, expect, it } from 'vitest';
import { manyWords, textsWith } from './many-words';

const spaced = (text: string) => text.split(' ').filter(Boolean);
const TEXTS = ['night purser', '', 'purser of the night watch', 'cook', 'cook cook'];

describe('the words of many texts', () => {
  it('are each text’s own, in its order, and every word is there once', () => {
    const { words, counts, places } = manyWords(TEXTS, spaced);
    expect(words).toEqual(['night', 'purser', 'of', 'the', 'watch', 'cook']);
    let from = 0;
    const each = Array.from(counts, (count) =>
      Array.from(places)
        .slice(from, (from += count))
        .map((place) => words[place]),
    );
    expect(each).toEqual(TEXTS.map(spaced));
    expect(places).toHaveLength(from);
  });

  it('say which texts have which of some, by the bits of each word', () => {
    const many = manyWords(TEXTS, spaced);
    const having = (bitsOf: (word: string) => number) => [...textsWith(many, bitsOf)];
    expect(having((word) => (word === 'night' ? 1 : 0))).toEqual([1, 0, 1, 0, 0]);
    expect(having((word) => (word === 'night' ? 1 : word === 'purser' ? 2 : 0))).toEqual(
      // Both of them in two of the texts, the one before the other in each its own way.
      [3, 0, 3, 0, 0],
    );
    // A word's bits can be several, and the highest there is.
    expect(having((word) => (word === 'cook' ? 5 : word === 'of' ? 2 ** 15 : 0))).toEqual([
      ...[0, 0, 2 ** 15, 5, 5],
    ]);
    expect(having(() => 0)).toEqual([0, 0, 0, 0, 0]);
    expect([...textsWith(manyWords([], spaced), () => 1)]).toEqual([]);
  });
});
