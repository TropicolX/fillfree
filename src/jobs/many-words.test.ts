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

  it('say which texts have one of some', () => {
    const many = manyWords(TEXTS, spaced);
    const having = (isOne: (word: string) => boolean) => [...textsWith(many, isOne)];
    expect(having((word) => word === 'night')).toEqual([1, 0, 1, 0, 0]);
    expect(having((word) => word.length === 4)).toEqual([0, 0, 0, 1, 1]);
    expect(having((word) => /^(?:watch|cook)$/.test(word))).toEqual([0, 0, 1, 1, 1]);
    expect(having(() => true)).toEqual([1, 0, 1, 1, 1]);
    expect(having(() => false)).toEqual([0, 0, 0, 0, 0]);
    expect([...textsWith(manyWords([], spaced), () => true)]).toEqual([]);
  });
});
