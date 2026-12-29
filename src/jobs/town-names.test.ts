import { describe, expect, it } from 'vitest';
import { plain } from '../engine/fit';
import { LONGEST_TOWN, sameWords, TOWNS, townAlone, townNamed } from './town-names';

/* The towns that go by more than one name, and what each is found by. */

const names = TOWNS.flatMap((town) => town.split('|'));

describe('the towns’ names', () => {
  it('are each written as a place’s words are read, and no longer than is looked for', () => {
    expect(names.filter((name) => plain(name) !== name)).toEqual([]);
    expect(names.filter((name) => name.split(' ').length > LONGEST_TOWN)).toEqual([]);
  });

  it('are each one town’s alone, which has another', () => {
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
    expect(TOWNS.filter((town) => !town.includes('|'))).toEqual([]);
  });

  it('are found by any of them, however it’s written, and by nothing else', () => {
    const cologne = [['cologne'], ['koln'], ['koeln']];
    expect(['Cologne', 'KÖLN', 'koeln'].map(townNamed)).toEqual([cologne, cologne, cologne]);
    expect(townNamed('Washington, D.C.')).toEqual(townNamed('washington dc'));
    expect(['Kelpwick', 'Colog', 'Cologne Kelpwick', ''].map(townNamed)).toEqual(
      Array(4).fill(undefined),
    );
  });

  it('are found by the short ones that say other places too only where they’re asked for so', () => {
    expect(townAlone('la')).toEqual(townNamed('Los Angeles'));
    expect(['l a', 'k l', 'd c'].map(townAlone)).toEqual(['la', 'kl', 'dc'].map(townAlone));
    expect(townAlone('dc')).toContainEqual(['washington', 'district', 'of', 'columbia']);
    expect(['la', 'kl', 'dc'].map(townNamed)).toEqual([undefined, undefined, undefined]);
    expect(townAlone('nyc')).toBeUndefined();
  });
});

describe('a word of a name that’s shortened', () => {
  it('is the same word written out, and the other way about', () => {
    const words = ['saint', 'fort', 'mount'];
    for (const word of words) {
      const [short = ''] = sameWords(word);
      expect(sameWords(short), word).toContain(word);
    }
    expect(sameWords('sankt')).toEqual(['st']);
    expect(sameWords('port')).toEqual([]);
  });
});
