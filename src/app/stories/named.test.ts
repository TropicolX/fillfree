import { describe, expect, it } from 'vitest';
import type { BankEntry } from '../../bank/entry';
import { AS_WORDS, namedIn, NO_ONE, THEIR_NAME, withChoice } from './named';

/* "People in it" on a made-up deckhand's story (SPEC 4.14). */

const story = (
  words: string,
  people: { name: string; as: string | null }[] = [],
  where: BankEntry['where'] = null,
) => ({ words, facts: [], people, where });

describe('the people a story names', () => {
  it('are each once, in the order its words name them, with how fillfree says them', () => {
    const told = story(
      'My manager, Priya, asked me to cover. I covered for Tunde, then sailed with Kemi, ' +
        'and Ruby Okafor helped. Later I spoke to Harbour Ferries about staying.',
      [
        { name: 'Ruby Okafor', as: null },
        { name: 'Tunde', as: 'a colleague' },
      ],
    );
    expect(namedIn(told, ['Harbour Ferries'])).toEqual([
      { name: 'Priya', chosen: AS_WORDS, words: 'my manager' },
      { name: 'Tunde', chosen: 'a colleague' },
      { name: 'Kemi', chosen: undefined },
      { name: 'Ruby Okafor', chosen: NO_ONE },
    ]);
  });

  it('say someone only what they did names as "Someone else", and a kept name as theirs', () => {
    expect(namedIn(story('Tunde said it would hold.'))).toEqual([
      { name: 'Tunde', chosen: 'someone' },
    ]);
    expect(namedIn(story('Tunde said it would hold.', [{ name: 'Tunde', as: 'Tunde' }]))).toEqual([
      { name: 'Tunde', chosen: THEIR_NAME },
    ]);
  });

  it('are none in a story that names no one', () => {
    expect(namedIn(story('I ran the night rota for two years.'))).toEqual([]);
  });

  it('are named in its confirmed facts too, as requests send them', () => {
    const told = {
      ...story('I covered the night rota.'),
      facts: [
        { id: 'f1', text: 'The rota went to Kemi for sign-off.', confirmed: true },
        { id: 'f2', text: 'I swapped shifts with Tunde.', confirmed: false },
      ],
    };
    expect(namedIn(told)).toEqual([{ name: 'Kemi', chosen: undefined }]);
  });

  it('are never where the story happened, as requests have it', () => {
    const told = story('I spoke to Coastal Crossings about staying.', [], {
      kind: 'job',
      name: 'Coastal Crossings',
    });
    expect(namedIn(told)).toEqual([]);
  });
});

describe('a choice for one of them', () => {
  it('replaces what was said for them, and going back to their words drops it', () => {
    const people = [
      { name: 'Tunde', as: 'a colleague' },
      { name: 'Kemi', as: null },
    ];
    expect(withChoice(people, 'Tunde', 'my manager')).toEqual([
      { name: 'Kemi', as: null },
      { name: 'Tunde', as: 'my manager' },
    ]);
    expect(withChoice(people, 'Kemi', THEIR_NAME)).toEqual([
      { name: 'Tunde', as: 'a colleague' },
      { name: 'Kemi', as: 'Kemi' },
    ]);
    expect(withChoice(people, 'Priya', NO_ONE)).toEqual([...people, { name: 'Priya', as: null }]);
    expect(withChoice(people, 'Tunde', AS_WORDS)).toEqual([{ name: 'Kemi', as: null }]);
  });
});
