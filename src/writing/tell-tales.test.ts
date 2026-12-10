import { describe, expect, it } from 'vitest';
import { listsThree, rewritten, sentencesOf, tellTalesIn, type Tripped } from './tell-tales';

/* Tell-tale phrases in a made-up deckhand's drafts, found sentence by sentence. */

/** Each tripped sentence's words and why, without where it sits. */
const found = (text: string, theirs?: string) =>
  tellTalesIn(text, theirs).map(({ words, why }) => ({ words, why }));

describe('the sentences of a draft', () => {
  it('runs each from one stop to the next or to its line’s end, where it sits in the draft', () => {
    const text =
      'I ran the rota.  It worked!\nEvery crossing sailed on time  \n\nWhy? The crew asked.';
    const sentences = sentencesOf(text);
    expect(sentences.map(({ words }) => words)).toEqual([
      'I ran the rota.',
      'It worked!',
      'Every crossing sailed on time',
      'Why?',
      'The crew asked.',
    ]);
    for (const { start, end, words } of sentences) expect(text.slice(start, end)).toBe(words);
  });

  it('keeps an abbreviation, a decimal, an address and a closing quote inside their sentence', () => {
    expect(
      sentencesOf(
        'I trained with Dr. Ferris, e.g. on radar. We cut delays by 3.5 hours on harbourferries.example. She said "Go." Then we went.',
      ).map(({ words }) => words),
    ).toEqual([
      'I trained with Dr. Ferris, e.g. on radar.',
      'We cut delays by 3.5 hours on harbourferries.example.',
      'She said "Go."',
      'Then we went.',
    ]);
  });

  it('leaves a bullet’s marker at the start of its line outside its first sentence', () => {
    const points = '- I ran the rota! It held.\n  * I trained starters.\n• Then - we sailed.';
    expect(sentencesOf(points)).toEqual([
      { start: 2, end: 17, words: 'I ran the rota!' },
      { start: 18, end: 26, words: 'It held.' },
      { start: 31, end: 50, words: 'I trained starters.' },
      { start: 53, end: 70, words: 'Then - we sailed.' },
    ]);
    // A dash inside a line, or a minus before a number, isn't a bullet's.
    expect(sentencesOf('It held. - Then we sailed.').map(({ words }) => words)).toEqual([
      'It held.',
      '- Then we sailed.',
    ]);
    expect(sentencesOf('-5 degrees, and we sailed.').map(({ words }) => words)).toEqual([
      '-5 degrees, and we sailed.',
    ]);
  });
});

describe('tell-tale phrases', () => {
  it('finds each pattern in only the sentence that has it', () => {
    expect(
      found(
        'I ran the night rota for a year. I’m passionate about safe crossings. I leveraged the old timetable to fill the gaps. The crew liked the new shifts.',
      ),
    ).toEqual([
      { words: 'I’m passionate about safe crossings.', why: ['a buzzword'] },
      { words: 'I leveraged the old timetable to fill the gaps.', why: ['a buzzword'] },
    ]);
    expect(found('I’m excited to join a fast-paced crew.')).toEqual([
      { words: 'I’m excited to join a fast-paced crew.', why: ['a buzzword', 'excited'] },
    ]);
    expect(found('I am truly thrilled by the route. I swapped two shifts.')).toEqual([
      { words: 'I am truly thrilled by the route.', why: ['excited'] },
    ]);
    expect(
      found('It not only fixed the rota but also cut overtime. Nobody missed a crossing.'),
    ).toEqual([{ words: 'It not only fixed the rota but also cut overtime.', why: ['not only'] }]);
    expect(found('Every crossing sailed on time! The skipper kept the rota.')).toEqual([
      { words: 'Every crossing sailed on time!', why: ['an exclamation mark'] },
    ]);
    expect(found('I thrive in a dynamic team. We work as one.')).toEqual([
      { words: 'I thrive in a dynamic team.', why: ['a buzzword'] },
    ]);
  });

  it('finds every em dash, and spaced dashes only where there are two or more', () => {
    expect(found('I swapped the shifts — nobody worked two nights running. It held.')).toEqual([
      { words: 'I swapped the shifts — nobody worked two nights running.', why: ['a dash'] },
    ]);
    // One spaced dash is ordinary, and a hyphen in a word isn't a dash.
    expect(
      found(
        'I swapped the shifts - nobody worked two nights running on the four-day rota. It held.',
      ),
    ).toEqual([]);
    expect(
      found('I swapped the shifts - nobody worked two nights. It held – the skipper kept it.'),
    ).toEqual([
      { words: 'I swapped the shifts - nobody worked two nights.', why: ['a dash'] },
      { words: 'It held – the skipper kept it.', why: ['a dash'] },
    ]);
    // A range isn't a dash: 2019–2021 has no spaces round it.
    expect(found('I worked the ferries from 2019–2021. I ran the rota in 2020.')).toEqual([]);
  });

  it('finds lists of three only where two or more sentences have one', () => {
    const one = 'I checked the radar, the lights and the radio. Then we sailed.';
    expect(found(one)).toEqual([]);
    expect(
      found(
        'I checked the radar, the lights and the radio. I briefed the crew, the cook and the mate. Then we sailed.',
      ),
    ).toEqual([
      { words: 'I checked the radar, the lights and the radio.', why: ['a list of three'] },
      { words: 'I briefed the crew, the cook and the mate.', why: ['a list of three'] },
    ]);
  });

  it('leaves a buzzword or “I’m excited” they wrote themselves, and their kin in other forms', () => {
    const theirs = 'I leverage the tide tables every morning, and I’m excited to keep learning.';
    expect(
      found(
        'I leveraged the tide tables to plan each crossing. I’m excited to learn more.',
        theirs,
      ),
    ).toEqual([]);
    // Another buzzword in the same sentence still trips.
    expect(found('I leveraged the tables in a fast-paced week.', theirs)).toEqual([
      { words: 'I leveraged the tables in a fast-paced week.', why: ['a buzzword'] },
    ]);
  });

  it('finds a sentence that names fillfree or what they tapped on it, unless their words do', () => {
    expect(
      found('I tapped the people as the reason. I grew up on the island ferries.', 'The people'),
    ).toEqual([{ words: 'I tapped the people as the reason.', why: ['fillfree named'] }]);
    expect(found('On fillfree I picked growth. I want to learn the planning side.')).toEqual([
      { words: 'On fillfree I picked growth.', why: ['fillfree named'] },
    ]);
    expect(found('The chips I chose say it: the people and the product.')).toEqual([
      { words: 'The chips I chose say it: the people and the product.', why: ['fillfree named'] },
    ]);
    // Their own word stays theirs, and a word with "tap" in it isn't one.
    const theirs = 'I tapped every keg on the night shift and logged the chips we sold.';
    expect(found('I tapped the kegs each night. We sold more chips.', theirs)).toEqual([]);
    expect(found('I kept the taproom and the tape library in order.')).toEqual([]);
    // Nor is the employer's: a word the question asks with.
    const asked = 'Why do you want to work on our chip designs?';
    expect(tellTalesIn('I want to work on your chip designs.', '', asked)).toEqual([]);
  });

  it('finds nothing in drafts that read like a person', () => {
    for (const draft of [
      'I want to work at Harbour Ferries because of the people. I grew up on the island ferries, so this is a world I already know. Your four-day week also stands out to me.',
      'When two of the crew left in the same month, the night crossings were left short, so I asked the skipper whether I could redo the rota myself. I swapped the shifts round so that nobody worked two nights in a row, and every crossing that month sailed on time.',
      'I plan the shift before it starts and check it with the crew. If something changes, I tell them first.',
      'I use dynamic positioning on the larger vessels, and the chart plotter on every crossing.',
      // Clauses joined by commas, as people write them.
      'On Monday, the skipper left, and I took the helm. When the storm hit, the crew rested, and we waited it out.',
      'I joined in 2019, stayed two years, and left for the island run. After that, I trained mates, and I still do.',
      'Within a year, revenue grew and costs fell. By the end, I ran the team. Afterwards, Sam left and Jo stayed.',
      'Over the next year, sales grew and costs fell. Late in the evening, Sam left and Jo stayed.',
      'I fixed the engine, the crew rested and the mate slept. On Monday, the skipper left, the crew rested and the mate slept.',
    ]) {
      expect(tellTalesIn(draft)).toEqual([]);
    }
  });
});

describe('a list of three', () => {
  it('is three things alike, with or without the comma before “and”', () => {
    for (const listed of [
      'I checked the radar, the lights and the radio.',
      'We kept speed, safety, and comfort in mind.',
      'My notes are clear, short and plain.',
      'I briefed the crew, the cook or the mate before each crossing.',
      'I checked the port radar, the starboard lights and the VHF radio.',
      'I went to Cowes twice, to Ryde once and to Yarmouth every week.',
      'My notes, my logs and my charts were in order.',
      'I listened, I learned, and I grew.',
      // Three clauses alike in shape are a list of three too: one is ordinary, a habit trips.
      'On Monday, the skipper left, the crew rested and the mate slept.',
      // An opening phrase is skipped, and only the first piece is one.
      'On the night run, in fog, in rain or in wind, I kept the radar on.',
    ]) {
      expect(listsThree(listed)).toBe(true);
    }
  });

  it('is never clauses joined by commas, nor an opening phrase before two things', () => {
    for (const told of [
      'On Monday, the skipper left, and I took the helm.',
      'When the storm hit, the crew rested, and we waited it out.',
      'I joined in 2019, stayed two years, and left for the island run.',
      'After that, I trained mates, and I still do.',
      'Jo left, Sam stayed and I took over.',
      'When we docked, Jo left, Sam stayed and I took over.',
      'In 2019, I joined the ferries, stayed two years, and left for good.',
      'Afterwards, Sam left and Jo stayed.',
      'Within a year, revenue grew and costs fell.',
      'Later that year, Sam left and Jo stayed.',
      'Within the hour, the radar and the radio failed.',
      'Because of the fog, the radar and the radio failed.',
      'Over the next year, sales grew and costs fell.',
      'Late in the evening, Sam left and Jo stayed.',
      'Within two short years, revenue grew and costs fell.',
      'Late in the evening, the radar and the radio failed.',
      'I left at dawn, Sam stayed and Jo slept.',
      'I said the plan would work, the crew and the mate agreed.',
      'I fixed the engine, the crew rested and the mate slept.',
      // Two words apiece, alike only in length: a list it misses, as it can't be told from clauses.
      'I bring clear thinking, steady hands and calm judgement.',
      'In March, I ran drills and passed.',
      'In March, the radar and the radio failed.',
      'I use dynamic positioning on the larger vessels, and the chart plotter on every crossing.',
      'We sailed at 1,200 knots, and nobody noticed.',
    ]) {
      expect(listsThree(told)).toBe(false);
    }
  });
});

describe('a draft rewritten', () => {
  it('replaces only the sentences that tripped, and leaves every other character as it was', () => {
    const draft =
      'I ran the night rota for a year.  I’m passionate about safe crossings!\nThe crew kept the rota. I not only fixed it but also trained the next mate — twice.';
    const tripped: Tripped[] = tellTalesIn(draft);
    expect(tripped.map(({ why }) => why)).toEqual([
      ['a buzzword', 'an exclamation mark'],
      ['not only', 'a dash'],
    ]);
    expect(
      rewritten(draft, tripped, [
        'I care about safe crossings.',
        'I fixed it and trained the next mate twice.',
      ]),
    ).toBe(
      'I ran the night rota for a year.  I care about safe crossings.\nThe crew kept the rota. I fixed it and trained the next mate twice.',
    );
  });

  it('takes a rewrite for every sentence, and no more', () => {
    const draft = 'Every crossing sailed on time! The crew kept the rota.';
    expect(() => rewritten(draft, tellTalesIn(draft), [])).toThrow();
  });
});
