import { describe, expect, it } from 'vitest';
import { runTask } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import type { Hook } from '../../research/hooks';
import { writeTask } from '../../writing/write';
import {
  boxesOf,
  HOOKS,
  leftLine,
  THE_PAY,
  whyAnswering,
  whyAsks,
  whyDraft,
  whyParts,
  withoutPay,
} from './why-here';

/* Why, at the question (SPEC 4.14; DESIGN 6): the tap card's chips and its draft, in code. */

describe('what the why card asks', () => {
  it('asks what drew them, any of SPEC’s chips, "The pay" last, then their own words', () => {
    const { asks, lineLabel } = whyAsks();

    expect(
      asks.map(({ prompt, many, choices }) => [prompt, many, choices.map(({ words }) => words)]),
    ).toEqual([
      [
        'What drew you to it?',
        true,
        [
          'The product',
          'The mission',
          'The people',
          'Growth',
          'The tools',
          'Remote',
          'I use it',
          'The pay',
        ],
      ],
    ]);
    expect(lineLabel).toBe('In your own words (optional)');
  });

  it('opens with the chips they tapped as they saved the job, in its order, and no other', () => {
    const [drew] = whyAsks(['The pay', 'Remote', 'The view from the bridge']).asks;

    expect(drew?.picked).toEqual(['Remote', 'The pay']);
    expect(drew?.note).toBe('Tapped as you saved the job. The pay stays out of your answer.');
    expect(whyAsks().asks[0]).not.toHaveProperty('picked');
    expect(whyAsks(['The view from the bridge']).asks[0]?.note).toBe(
      'The pay stays out of your answer.',
    );
  });
});

describe('the why draft', () => {
  it('says what drew them in one sentence, that they use it, then their line', () => {
    expect(
      whyDraft(
        { drew: ['The product', 'The people', 'Growth', 'I use it'] },
        'The night timetable app is how I plan every crossing',
      ),
    ).toBe(
      'What draws me here is the product, the people and the room to grow. I use it myself. The night timetable app is how I plan every crossing.',
    );
    expect(whyDraft({ drew: ['Remote'] }, '')).toBe('What draws me here is working remotely.');
    expect(whyDraft({ drew: ['Remote'] }, 'the crossings run all year')).toBe(
      'What draws me here is working remotely. The crossings run all year.',
    );
  });

  it('never says the pay, and writes nothing from the pay alone', () => {
    const draft = whyDraft({ drew: ['The mission', THE_PAY] }, '');

    expect(draft).toBe('What draws me here is the mission.');
    expect(draft.toLowerCase()).not.toContain('pay');
    expect(whyDraft({ drew: [THE_PAY] }, '  ')).toBe('');
    // Said under the chips before they tap.
    expect(whyAsks().asks[0]?.note).toBe('The pay stays out of your answer.');
  });

  it('says the company’s hooks they ticked, in the card’s order, after what drew them, and never one they didn’t', () => {
    const hook = (words: string, said: string): Hook => ({
      words,
      said,
      passage: words,
      source: 'posting',
    });
    const hooks = [
      hook('We keep 12 islands connected all year.', 'that you keep 12 islands connected all year'),
      hook('the four-day week', 'the four-day week'),
      hook('Single cabins on long crossings', 'single cabins on long crossings'),
    ];
    const draft = whyDraft(
      {
        drew: ['The mission', 'I use it'],
        [HOOKS]: ['the four-day week', 'We keep 12 islands connected all year.'],
      },
      'I grew up on the islands',
      hooks,
    );

    expect(draft).toBe(
      'What draws me here is the mission. What stands out to me is that you keep 12 islands connected all year and the four-day week. I use it myself. I grew up on the islands.',
    );
    expect(draft.toLowerCase()).not.toContain('cabins');
    expect(whyDraft({ [HOOKS]: ['the four-day week'] }, '', hooks)).toBe(
      'What stands out to me is the four-day week.',
    );
    expect(whyDraft({ drew: [THE_PAY], [HOOKS]: [] }, '', hooks)).toBe('');
  });

  it('keeps the pay out of what a request may use', () => {
    expect(withoutPay(['The tools', THE_PAY, 'Remote'])).toEqual(['The tools', 'Remote']);
  });
});

describe('what their AI writes the why answer from', () => {
  const question = 'Why do you want to work here?';
  const hooks: Hook[] = [
    { words: 'We keep 12 islands connected all year.', said: '', passage: '', source: 'posting' },
    { words: 'Single cabins on long crossings', said: '', passage: '', source: 'posting' },
    {
      words: 'a four-day week',
      said: '',
      passage: 'Crews work four days on.',
      source: 'site',
      page: 'https://harbour-ferries.example/crew',
    },
  ];
  const tapped = {
    drew: ['The mission', 'I use it', THE_PAY],
    [HOOKS]: ['a four-day week', 'We keep 12 islands connected all year.'],
  };

  it('is a note of what drew them, never the pay, their line, and the hooks they ticked in the card’s order', () => {
    const answering = whyAnswering(question, tapped, '  I grew up on the islands  ', hooks);

    expect(answering.question).toBe(question);
    expect(answering.entry).toMatchObject({
      shelf: 'why',
      words: 'I grew up on the islands',
      taps: ['The mission', 'I use it'],
      private: false,
    });
    expect(answering.ticked).toEqual(['We keep 12 islands connected all year.', 'a four-day week']);
    expect(whyAnswering(question, {}, '', hooks)).toMatchObject({
      ticked: [],
      entry: { taps: [] },
    });
  });

  it('sends their AI nothing of a hook they left unticked, or the pay', async () => {
    const provider = scriptedProvider([{ value: { parts: ['I grew up on the islands.'] } }]);
    await runTask(writeTask(whyAnswering(question, tapped, 'I grew up on the islands', hooks)), {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
    const sent = JSON.stringify(provider.requests[0]?.messages ?? []);

    expect(sent).toContain('We keep 12 islands connected all year.');
    expect(sent).toContain('a four-day week');
    expect(sent).not.toContain('Single cabins');
    expect(sent).not.toContain(THE_PAY);
  });
});

describe('a why question that asks something else too', () => {
  const question =
    'Why do you want to join Berth 7 Ferries? How does your work so far fit the role?';
  const fit = 'How does your work so far fit the role?';

  it('is answered by what drew them where code reads a why, and by a box elsewhere', () => {
    expect(whyParts(question)).toEqual({
      all: ['Why do you want to join Berth 7 Ferries?', fit],
      drew: ['Why do you want to join Berth 7 Ferries?'],
    });
    expect(boxesOf(whyParts(question))).toEqual([fit]);
    expect(boxesOf(whyParts('Why us? What excites you about the role?'))).toEqual([]);
    expect(boxesOf(whyParts('Why do you want to work here?'))).toEqual([]);
    // A question code reads no why in, which their AI sorted: what drew them answers its first part.
    expect(whyParts('Tell us what you know about us. How does your work fit?').drew).toEqual([
      'Tell us what you know about us.',
    ]);
  });

  it('is drafted a passage a part, in the question’s order, their words as they said them', () => {
    const parts = whyParts(question);
    expect(
      whyDraft({ drew: ['Growth'] }, '', [], { [fit]: 'i ran the night crossings' }, parts),
    ).toBe('What draws me here is the room to grow.\n\nI ran the night crossings.');
    expect(whyDraft({ drew: ['Growth'] }, '', [], {}, parts)).toBe(
      'What draws me here is the room to grow.',
    );
    expect(whyDraft({ drew: [THE_PAY] }, '', [], { [fit]: 'Night crossings.' }, parts)).toBe(
      'Night crossings.',
    );
  });

  it('sends their words for a part as theirs, and leaves a part with nothing of theirs to them', () => {
    expect(
      whyAnswering(question, { drew: ['Growth'] }, '', [], { [fit]: ' Night crossings ' }),
    ).toMatchObject({ theirParts: [{ part: fit, words: 'Night crossings' }] });
    const left = whyAnswering(question, { drew: ['Growth'] }, '', [], { [fit]: '  ' });
    expect(left.leftToThem).toEqual([fit]);
    expect(left.theirParts).toBeUndefined();
    expect(
      whyAnswering(question, { drew: [THE_PAY] }, '', [], { [fit]: 'Night crossings' }).leftToThem,
    ).toEqual(['Why do you want to join Berth 7 Ferries?']);
    expect(whyAnswering(question, { drew: ['Growth'] }, 'I sail', [])).toMatchObject({
      leftToThem: [fit],
    });
  });

  it('says which parts are left for them to add', () => {
    const parts = whyParts(question);
    expect(leftLine(parts, { drew: ['Growth'] }, '', {})).toBe(
      'The second part is left for you to add.',
    );
    expect(leftLine(parts, { drew: [THE_PAY] }, '', { [fit]: 'Night crossings' })).toBe(
      'The first part is left for you to add.',
    );
    expect(leftLine(parts, { drew: ['Growth'] }, '', { [fit]: 'Night crossings' })).toBe('');
    const three = whyParts(
      'Why do you want to join Berth 7 Ferries? How does your work so far fit the role? When could you start?',
    );
    expect(leftLine(three, {}, 'I sail', {})).toBe(
      'The second and third parts are left for you to add.',
    );
  });
});
