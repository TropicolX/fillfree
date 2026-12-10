import { describe, expect, it } from 'vitest';
import { sharedPhrases, type Said } from './shared-phrases';

const said = (who: string, words: string, more: Partial<Said> = {}): Said => ({
  who,
  asked: 'Is there anything else you would like us to know?',
  words,
  theirs: '',
  ...more,
});

describe('sharedPhrases', () => {
  it('finds a phrase of five words or more two people’s answers share, as far as it runs', () => {
    expect(
      sharedPhrases([
        said('Ada', 'The ferry timetable is a big part of why I stayed. It ran late.'),
        said('Ben', 'The night shift is a big part of why I left.'),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'is a big part of why i' }]);
  });

  it('finds none of four words', () => {
    expect(
      sharedPhrases([
        said('Ada', 'That was a big part of it.'),
        said('Ben', 'Ferries are a big part of my week.'),
      ]),
    ).toEqual([]);
  });

  it('reads past case, curly apostrophes and punctuation', () => {
    expect(
      sharedPhrases([
        said('Ada', 'It’s taught me a lot, honestly.'),
        said('Ben', 'Sailing? It’s TAUGHT me a lot.'),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: "it's taught me a lot" }]);
  });

  it('finds a phrase that ends both answers', () => {
    expect(
      sharedPhrases([
        said('Ada', 'Mostly it is the old harbour at dawn.'),
        said('Ben', 'What I miss is the old harbour at dawn'),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'is the old harbour at dawn' }]);
  });

  it('compares no one’s answers with their own', () => {
    expect(
      sharedPhrases([
        said('Ada', 'The ferry timetable is a big part of why I stayed.'),
        said('Ada', 'The night shift is a big part of why I left.'),
      ]),
    ).toEqual([]);
  });

  it('leaves out the question’s own words, as asked and said back in the first person', () => {
    const asked = 'Why do you want to join Northwind?';
    expect(
      sharedPhrases([
        said('Ada', 'I want to join Northwind for the boats.', { asked }),
        said('Ben', 'Honestly, I want to join Northwind since I sail.', { asked }),
      ]),
    ).toEqual([]);
    const missed = 'What would you do if you missed a deadline?';
    expect(
      sharedPhrases([
        said('Ada', 'If you missed a deadline, tell people early.', { asked: missed }),
        said('Ben', 'Say if you missed a deadline, then fix it.', { asked: 'Anything else?' }),
      ]),
    ).toEqual([]);
  });

  it('leaves out the question said back with “you” as “me”', () => {
    const asked = 'What draws you to Northwind?';
    expect(
      sharedPhrases([
        said('Ada', 'The ferries are what draws me to Northwind.', { asked }),
        said('Ben', 'Mostly the crew, which is what draws me to Northwind.', { asked }),
      ]),
    ).toEqual([]);
  });

  it('counts a word beyond the question’s with it, as a question said back and then answered', () => {
    const asked = 'Why do you want to join Northwind?';
    expect(
      sharedPhrases([
        said('Ada', 'I want to join Northwind because of the boats.', { asked }),
        said('Ben', 'I want to join Northwind because I sail.', { asked }),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'i want to join northwind because' }]);
  });

  it('leaves out words both of them gave, and counts words only one gave', () => {
    expect(
      sharedPhrases([
        said('Ada', 'I grew up in a harbour town.', { theirs: 'i grew up in a harbour town' }),
        said('Ben', 'I grew up in a farmhouse.', { theirs: 'I grew up in a farmhouse, no sea' }),
        said('Cal', 'I grew up in a quiet valley.', { theirs: 'a valley childhood' }),
      ]),
    ).toEqual([
      { between: ['Ada', 'Cal'], phrase: 'i grew up in a' },
      { between: ['Ben', 'Cal'], phrase: 'i grew up in a' },
    ]);
  });

  it('counts a company’s name as one word, so a phrase’s length isn’t the name’s', () => {
    const names = ['Practice Studio'];
    const asked = 'Why Practice Studio?';
    expect(
      sharedPhrases(
        [
          said('Ada', 'It’s the people at Practice Studio.', { asked }),
          said('Ben', 'The people at Practice Studio, mostly.', { asked }),
        ],
        names,
      ),
    ).toEqual([]);
    expect(
      sharedPhrases(
        [
          said('Ada', 'I like the crew at Practice Studio every morning.', { asked }),
          said('Ben', 'I see the crew at Practice Studio every week.', { asked }),
        ],
        names,
      ),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'the crew at practice studio every' }]);
  });

  it('reads a name only as a whole word', () => {
    expect(
      sharedPhrases(
        [
          said('Ada', 'I sailed with the Northwinds crew last summer.'),
          said('Ben', 'We raced the Northwinds crew last summer.'),
        ],
        ['Northwind'],
      ),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'the northwinds crew last summer' }]);
  });

  it('reads a name with an apostrophe on it, or written with a curly one, as one word', () => {
    const asked = 'Why Practice Studio?';
    expect(
      sharedPhrases(
        [
          said('Ada', 'I like the crew at Practice Studio’s, honestly.', { asked }),
          said('Ben', 'Mostly the crew at Practice Studio’s.', { asked }),
        ],
        ['Practice Studio'],
      ),
    ).toEqual([]);
    expect(
      sharedPhrases(
        [
          said('Ada', 'I like the crew at ‘Practice Studio’ there.', { asked }),
          said('Ben', 'I met the crew at ‘Practice Studio’ once.', { asked }),
        ],
        ['Practice Studio'],
      ),
    ).toEqual([]);
    expect(
      sharedPhrases(
        [
          said('Ada', 'The crew at Macy’s Toy Shop are why.'),
          said('Ben', 'It’s the crew at Macy’s Toy Shop, mostly.'),
        ],
        ['Macy’s Toy Shop'],
      ),
    ).toEqual([]);
  });

  it('gives each phrase once for two people, the longest of those found', () => {
    expect(
      sharedPhrases([
        said('Ada', 'The ferry timetable is a big part of why I stayed.'),
        said('Ada', 'The crew was a big part of why I stayed on.'),
        said('Ben', 'The night shift is a big part of why I left.'),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'is a big part of why i' }]);
  });

  it('gives each phrase once for two people, whichever of them answers first', () => {
    expect(
      sharedPhrases([
        said('Ada', 'The ferry timetable is a big part of why I stayed.'),
        said('Ben', 'The rota was a big part of why I left early.'),
        said('Ben', 'The night shift is a big part of why I left.'),
        said('Ada', 'The crew is a big part of why I stayed on.'),
      ]),
    ).toEqual([{ between: ['Ada', 'Ben'], phrase: 'is a big part of why i' }]);
  });
});
