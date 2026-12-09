import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../boards/description';
import { MOST_HOOKS, postingHooks, postingName } from './hooks';

/* A made-up employer's posting, in parts as its board's answer is read (src/boards/description.ts). */

const BOARD = 'coastal-crossings';
const part = (headings: string[], ...lines: string[]): PostingPart => ({ headings, lines });
const words = (parts: PostingPart[]) => postingHooks(parts, BOARD).map((hook) => hook.words);

describe('hooks in a posting’s own words', () => {
  it('takes hooks from the company’s own parts, not the role’s or the legal ones', () => {
    const hooks = postingHooks(
      [
        part(['About Coastal Crossings'], 'We keep 12 islands connected all year, in any weather.'),
        part(['Responsibilities'], 'Keep the bridge watch on the night crossings.'),
        part(['What we offer'], 'A four-day week at sea', 'Single cabins on long crossings'),
        part(['We’re an equal opportunity employer'], 'We welcome people of every background.'),
        part(['About you'], 'You have sailed in fog and kept your head.'),
        part(['We’d love to hear from you'], 'Send us a note about the boats you have sailed.'),
      ],
      BOARD,
    );
    expect(hooks).toEqual([
      {
        words: 'We keep 12 islands connected all year, in any weather.',
        said: 'that you keep 12 islands connected all year, in any weather',
        passage: 'We keep 12 islands connected all year, in any weather.',
        source: 'posting',
      },
      {
        words: 'A four-day week at sea',
        said: 'a four-day week at sea',
        passage: 'A four-day week at sea',
        source: 'posting',
      },
      {
        words: 'Single cabins on long crossings',
        said: 'single cabins on long crossings',
        passage: 'Single cabins on long crossings',
        source: 'posting',
      },
    ]);
  });

  it('says what speaks as the company to them, after “that”, and leaves its other words, and the US, as they are', () => {
    const hooks = postingHooks(
      [
        part(
          ['Who we are'],
          'We’re a crew of 60, and our ferries carry us and our neighbours.',
          'Coastal Crossings has run ferries between the US and Canada since 1990.',
        ),
      ],
      BOARD,
    );
    expect(hooks.map(({ words: shown, said }) => [shown, said])).toEqual([
      [
        'We’re a crew of 60, and our ferries carry us and our neighbours.',
        'that you’re a crew of 60, and your ferries carry you and your neighbours',
      ],
      [
        'Coastal Crossings has run ferries between the US and Canada since 1990.',
        'that Coastal Crossings has run ferries between the US and Canada since 1990',
      ],
    ]);
  });

  it('keeps a short line as it is, takes a paragraph a sentence at a time, and nothing too long', () => {
    const long =
      'We run a training programme that takes every new deckhand through radar, charts, first ' +
      'aid, fire drills, mooring, engine checks and the harbour rules of all 12 islands over ' +
      'their first season.';
    expect(
      words([
        part(
          ['Life at Coastal Crossings'],
          '• Meals at sea',
          'Cabins',
          `We sail every night of the year. Come aboard. The crossings take two hours. ${long}`,
        ),
      ]),
    ).toEqual([
      'Meals at sea',
      'We sail every night of the year.',
      'The crossings take two hours.',
    ]);
  });

  it('leaves out the pay, hiring, the legal kind, questions, links, and what can’t stand alone', () => {
    expect(
      words([
        part(
          ['Benefits'],
          'A salary of £40,000 and a yearly bonus',
          'Stock options for every crew member',
          'We are hiring deck officers in every harbour.',
          'We welcome everyone to our crews, regardless of background.',
          'Want to sail with us?',
          'More about our boats at www.example.com.',
          'We are looking for two deckhands this spring.',
          'We hired 40 new crew members last year.',
          'Our interview process takes a single week.',
          'We give every deckhand a cabin of their own.',
          'We read every letter our passengers send.',
          'We sail every night so no island waits.',
          'Ferries that carry your car across the sound',
          'We offer you a berth on every crossing.',
          'Follow our crews on the harbour blog.',
          'As a result, the ferries never miss a crossing.',
          'Here is what we offer:',
          'Paid parental leave for every parent',
          '$185,000 – 210,000 per year',
          '• £2,500 for learning every year',
          '120 000 € with a review each spring',
          'USD 120,000 to start, reviewed yearly',
          '95,000 GBP to start',
          'Between 90,000 and 110,000 a year',
          '40 hours a year to volunteer',
        ),
      ]),
    ).toEqual([
      'We give every deckhand a cabin of their own.',
      'We read every letter our passengers send.',
      'We sail every night so no island waits.',
      'Paid parental leave for every parent',
      '40 hours a year to volunteer',
    ]);
  });

  it('takes from before the first heading only what has the company as its subject', () => {
    const hooks = postingHooks(
      [
        part(
          [],
          'Coastal Crossings is looking for a deck officer for the night crossings.',
          'At Coastal Crossings, we keep 12 islands connected.',
          'The night crossings are the heart of the work.',
          'Keep the bridge watch on our night crossings.',
          'Coastal Crossings has run the island ferries for 30 years.',
          'Our crews come from every island.',
        ),
      ],
      BOARD,
    );
    expect(hooks.map(({ said }) => said)).toEqual([
      'that at Coastal Crossings, you keep 12 islands connected',
      'that Coastal Crossings has run the island ferries for 30 years',
      'that your crews come from every island',
    ]);
  });

  it('says each with a small first letter, but for a name: the company’s, or one in capitals', () => {
    const hooks = postingHooks(
      [
        part(
          ['What we offer'],
          'Family Planning Support',
          'SeaChart training on every bridge',
          'Flexible PTO',
          'Paid Time Off (PTO)',
          'Coastal Crossings owns every boat it sails.',
          'Every boat is built by hand in the Larkin yard.',
        ),
      ],
      BOARD,
    );
    expect(hooks.map(({ said }) => said)).toEqual([
      'Family Planning Support',
      'SeaChart training on every bridge',
      'flexible PTO',
      'Paid Time Off (PTO)',
      'that Coastal Crossings owns every boat it sails',
      'that every boat is built by hand in the Larkin yard',
    ]);
  });

  it('says a sentence after “that”, and a list item as it is, whether or not it ends in a full stop', () => {
    const hooks = postingHooks(
      [
        part(
          ['What we offer'],
          'Flexible hours.',
          'Medical, dental and vision cover for the whole crew.',
          'Generous shore leave!',
          'Every boat is built by hand in the Larkin yard.',
          'We crew every boat from the islands.',
          // Two sentences, so each is one, though "Crews rotate" has no verb of being.
          'Crews rotate every month. Read about them on the crew blog.',
        ),
      ],
      BOARD,
    );
    expect(hooks.map(({ said }) => said)).toEqual([
      'flexible hours',
      'medical, dental and vision cover for the whole crew',
      'generous shore leave',
      'that every boat is built by hand in the Larkin yard',
      'that you crew every boat from the islands',
      'that crews rotate every month',
    ]);
    expect(
      postingHooks(
        [
          part(
            ['Benefits'],
            'Every crew is home by dark',
            'Coastal Crossings radar training for every mate',
            'The Larkin yard’s own sea trials',
            'Island dates: May 1 to June 30.',
          ),
        ],
        BOARD,
      ).map(({ said }) => said),
    ).toEqual([
      'that every crew is home by dark',
      'Coastal Crossings radar training for every mate',
      'the Larkin yard’s own sea trials',
      'island dates: May 1 to June 30',
    ]);
  });

  it('knows the company by its board’s name in a heading, and a part by its innermost heading that says', () => {
    expect(
      words([
        part(
          ['Coastal Crossings is a crew-first company'],
          'Every deckhand gets a mentor in the first year.',
        ),
        part(['About us', 'Responsibilities'], 'Keep the night watch on the bridge.'),
        part(['What we’ll offer', 'Health'], 'Sea-sickness cover for the whole family'),
        part(['Harbour notes'], 'The harbour freezes over in January.'),
        part(['🌊  The community you will join'], 'Crews who have sailed together for years'),
        part(['Our Mission Statement'], 'We keep every island within an hour of the mainland.'),
        part(
          ['About us', 'Relocation Statement'],
          'Moving costs are covered for the first season.',
        ),
        part(['Our Values Statement'], 'Every crew cooks for the others'),
        part(['Culture and the galley'], 'Keep the galley stocked for the night crossings.'),
      ]),
    ).toEqual([
      'Every deckhand gets a mentor in the first year.',
      'Sea-sickness cover for the whole family',
      'Crews who have sailed together for years',
      'We keep every island within an hour of the mainland.',
      'Every crew cooks for the others',
    ]);
  });

  it('offers six at most, in turn from each part, each once', () => {
    const hooks = words([
      part(
        ['About us'],
        'We sail every night of the year.',
        'Our crews come from 12 islands.',
        'A four-day week at sea',
        'Our boats are built on the islands.',
      ),
      part(
        ['Benefits'],
        'A four-day week at sea',
        'Single cabins on long crossings',
        'Meals cooked on board',
        'Paid parental leave for every parent',
        'A yearly trip to another harbour',
      ),
    ]);
    expect(MOST_HOOKS).toBe(6);
    expect(hooks).toEqual([
      'We sail every night of the year.',
      'A four-day week at sea',
      'Our crews come from 12 islands.',
      'Single cabins on long crossings',
      'Meals cooked on board',
      'Our boats are built on the islands.',
    ]);
  });
});

describe('the company’s name as its posting writes it', () => {
  it('takes the fewest words that name its board, as written, with none of the marks around them', () => {
    expect(
      postingName(
        [part([], 'Join the crew at Coastal Crossings, where every boat is built in our yard.')],
        BOARD,
      ),
    ).toBe('Coastal Crossings');
    expect(postingName([part(['About Coastal Crossings’s fleet'])], BOARD)).toBe(
      'Coastal Crossings',
    );
    expect(postingName([part([], '(Coastal Crossings) is hiring.')], BOARD)).toBe(
      'Coastal Crossings',
    );
    expect(postingName([part([], 'The Coastal Crossings crew sails all year.')], BOARD)).toBe(
      'Coastal Crossings',
    );
  });

  it('keeps the capitalised words after a name its board has only the first word of, and no more', () => {
    const board = 'northwind';
    expect(postingName([part([], 'Northwind Freight Lines is hiring deckhands.')], board)).toBe(
      'Northwind Freight Lines',
    );
    expect(postingName([part([], 'Northwind is hiring a deckhand.')], board)).toBe('Northwind');
    expect(postingName([part([], 'Work at Northwind. Our boats are new.')], board)).toBe(
      'Northwind',
    );
  });

  it('grows no name in a heading, whose every word may have a capital, and takes one in a line first', () => {
    const board = 'northwind';
    expect(
      postingName(
        [part(['Northwind Benefits'], 'Northwind Freight Lines is hiring deckhands.')],
        board,
      ),
    ).toBe('Northwind Freight Lines');
    expect(postingName([part(['Life At Northwind Engineering'], 'We sail all year.')], board)).toBe(
      'Northwind',
    );
  });

  it('takes the first with a capital, from a heading or a line, over a lowercase one before it', () => {
    expect(
      postingName(
        [
          part([], 'Apply on the coastal crossings site.'),
          part(['Life at Coastal Crossings'], 'We sail all year.'),
        ],
        BOARD,
      ),
    ).toBe('Coastal Crossings');
    expect(postingName([part([], 'apply on the coastal crossings site.')], BOARD)).toBe(
      'coastal crossings',
    );
  });

  it('has none where the posting never names the company, nor where a word only starts like it', () => {
    expect(postingName([part(['About us'], 'We sail all year.')], BOARD)).toBeUndefined();
    expect(postingName([part([], 'Coastal waters, all year.')], BOARD)).toBeUndefined();
    expect(postingName([], BOARD)).toBeUndefined();
  });
});
