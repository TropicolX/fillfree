import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../examples';
import { fitOf, isGoodAsIs } from './fit';
import type { Tapped } from './tapped';

const SCENE =
  'Two boats were down for the north berth and nobody had noticed. The list on the wall was a day old, so I rang the skipper and moved one of them.';
const ASKED: Tapped = {
  question: 'How do you plan the crossings for a busy week?',
  rules: [],
  language: 'en',
  steps: [
    {
      prompt: 'At Kelpline, how did the week get planned?',
      tapped: [
        { name: 'the big crossings go on the board first' },
        { name: 'the skippers see it before anyone else' },
      ],
    },
    {
      prompt: 'Which of these happened?',
      tapped: [{ name: 'Two boats, one berth', scene: SCENE }],
    },
  ],
  length: [30, 90],
  resume: 'Fleet Planner at Kelpline. Planned 28 crossings a week across four piers with Ropebook.',
  examples: EXAMPLES,
};
const GOOD =
  'At Kelpline the big crossings went on the board first, and the skippers saw the plan before anyone else did. One week there were two boats down for the north berth and nobody had noticed. Turned out the list on the wall was a day old. I rang the skipper and moved one of them.';
const refused = (answer: string, more: Partial<Tapped> = {}) =>
  fitOf(answer, { ...ASKED, ...more }).refused.join(' / ');

describe('whether an answer from taps is one to show', () => {
  it('is, where it tells what they tapped the way they’d say it', () => {
    expect(refused(GOOD)).toBe('');
    expect(isGoodAsIs(GOOD, ASKED)).toBe(true);
  });

  it('may say what the resume does', () => {
    expect(refused(`${GOOD} There were 28 crossings a week, all in Ropebook.`)).toBe('');
  });

  it('isn’t, with a number, a name, a length of time or a person nobody gave', () => {
    expect(refused(`${GOOD} We ran 45 crossings.`)).toContain('“45”');
    expect(refused(`${GOOD} It was all in Knotwise.`)).toContain('“Knotwise”');
    expect(refused(`${GOOD} It took three hours.`)).toContain('how long it took');
    expect(refused(`${GOOD} A customer had complained.`)).toContain('nobody like that');
  });

  it('isn’t, with a result they didn’t give, or a use of the company’s own product', () => {
    expect(refused(`${GOOD} It all went smoothly after that.`)).toContain('came of it');
    const job = { title: 'Dock Scheduler', company: 'Harbour Ferries', posting: '' };
    expect(refused(`${GOOD} I use Harbour Ferries every week.`, { job })).toContain(
      'what the company makes',
    );
  });

  it('takes a name they gave, whatever word the sentence starts on', () => {
    expect(refused(`${GOOD} Mostly Ropebook for the lists.`)).toBe('');
  });

  it('isn’t, where only a part of a name, or a name in the middle of a sentence, is theirs', () => {
    expect(refused(`${GOOD} It was all in Inkwell Planner.`)).toContain('“Inkwell Planner”');
    expect(refused(`${GOOD} Inkwell Planner had it all.`)).toContain('“Inkwell Planner”');
    expect(refused(`${GOOD} It was all in Tidewater Rope.`)).toContain('“Tidewater Rope”');
    expect(refused(`${GOOD} Tidewater Rope had it all.`)).toContain('“Tidewater Rope”');
    expect(refused(`${GOOD} It was all in Inkwell Ropebook.`)).toContain('“Inkwell Ropebook”');
  });

  it('reads a German noun as a noun, and two words written as a name as one', () => {
    const steps = [
      { prompt: 'Wie wurde die Woche geplant?', tapped: [{ name: 'Die großen Fahrten zuerst' }] },
      {
        prompt: 'Was ist passiert?',
        tapped: [
          {
            name: 'Zwei Boote, ein Liegeplatz',
            scene:
              'Zwei Boote standen für denselben Liegeplatz auf der Liste, und keiner hatte es gemerkt.',
          },
        ],
      },
    ];
    const german: Partial<Tapped> = {
      language: 'de',
      question: 'Wie planen Sie eine volle Woche?',
      steps,
    };
    const answer =
      'Die großen Fahrten kamen zuerst auf die Liste an der Wand. Einmal standen zwei Boote für denselben Liegeplatz auf der Liste, und keiner hatte es gemerkt. Am Nachmittag war dann Ruhe im Hafen.';
    expect(refused(answer, german)).toBe('');
    expect(refused(`${answer} Das lief alles über Inkwell Planner.`, german)).toContain(
      '“Inkwell Planner”',
    );
  });

  it('isn’t, where what happened is left out, unless it was one of several they tapped', () => {
    const without =
      'At Kelpline the big crossings went on the board first, and the skippers saw the plan before anyone else did.';
    expect(refused(without)).toContain('it left this out: Two boats, one berth');
    const [first, second] = ASKED.steps;
    const steps = [
      ...(first === undefined ? [] : [first]),
      {
        prompt: 'What have you used it for?',
        tapped: [
          ...(second?.tapped ?? []),
          { name: 'Late boats', scene: 'The board showed who was late and by which tide.' },
        ],
      },
    ];
    expect(refused(without, { steps })).toBe('');
  });

  it('isn’t, where their own words are left out', () => {
    const typed = 'I also keep a spare deckhand on call for Sundays because of the tides';
    const steps = [...ASKED.steps, { prompt: 'Anything else?', tapped: [], typed }];
    expect(refused(GOOD, { steps })).toContain(`it left this out: ${typed}`);
    expect(
      refused(`${GOOD} I keep a spare deckhand on call for Sundays too, because of the tides.`, {
        steps,
      }),
    ).toBe('');
  });

  it('doesn’t look for how a sum was sent, which an answer says by its size', () => {
    const sent = '[a sum in the tens of thousands of pounds]';
    const last = (more: Tapped['steps'][number]) => ({
      steps: [...ASKED.steps.slice(0, 1), more],
      sums: '£30k',
    });
    const start =
      'At Kelpline the big crossings went on the board first, and the skippers saw it before anyone else.';
    const typed = last({
      prompt: 'What came of it?',
      tapped: [],
      typed: `We cut ${sent} of fuel by leaving later`,
    });
    expect(refused(`${start} Leaving later cut a five-figure fuel bill.`, typed)).toBe('');
    expect(refused(start, typed)).toContain('it left this out');
    const scene = last({
      prompt: 'Which of these happened?',
      tapped: [{ name: 'The fuel bill', scene: `Fuel was ${sent}, so we left later.` }],
    });
    expect(refused(`${start} Fuel was a five-figure cost, so we left later.`, scene)).toBe('');
    // With a sum alone there's nothing else to look for.
    const alone = last({ prompt: 'What came of it?', tapped: [], typed: `It cost ${sent}` });
    expect(refused(`${start} It was a five-figure job.`, alone)).toBe('');
  });

  it('doesn’t look for words typed in another language, or too few to be told from any others', () => {
    const typing = (typed: string) => ({
      steps: [...ASKED.steps, { prompt: 'Anything else?', tapped: [], typed }],
    });
    expect(refused(GOOD, typing('También tengo un marinero de guardia los domingos'))).toBe('');
    expect(refused(GOOD, typing('Nope'))).toBe('');
    const typed =
      'Un cliente se quejó porque el barco llegó tarde, así que llamé al capitán y lo cambiamos de muelle';
    const told =
      'A customer complained that the boat was late, so I rang the skipper and we moved it.';
    expect(refused(told, { steps: [{ prompt: 'What happened?', tapped: [], typed }] })).toBe('');
    const tapped = [{ name: 'Un barco tarde', scene: typed }];
    expect(refused(told, { steps: [{ prompt: 'What happened?', tapped }] })).toBe('');
    // The taps beside it are in the answer's own language.
    expect(refused(`${GOOD} ${told}`, typing(typed))).toBe('');
    expect(
      refused(
        `${GOOD} I keep three spare deckhands on call for Sundays.`,
        typing('También tengo tres marineros de guardia los domingos'),
      ),
    ).toBe('');
    expect(refused(GOOD, typing('Spare deckhand Sundays'))).toContain('it left this out');
  });

  it('isn’t, in the words of another answer on the form or of an example', () => {
    const beside = ['We keep a paper copy of the crossings in the harbour office drawer.'];
    const said = `${GOOD} There’s a paper copy of the crossings in the harbour office drawer.`;
    expect(refused(said)).toBe('');
    expect(refused(said, { beside })).toContain('another answer’s words');
    expect(refused(`${GOOD} It wasn’t a huge deal in the end.`)).toContain(
      'another answer’s words',
    );
  });

  it('isn’t, where it breaks the form’s rule, opens as a letter, is a list or has a gap', () => {
    expect(refused(GOOD, { rules: [{ kind: 'most-words', count: 20 }] })).toContain(
      'it broke what the form asks',
    );
    expect(refused(`Dear hiring manager,\n\n${GOOD}`)).toContain('as a letter does');
    const list = GOOD.split('. ')
      .map((one) => `- ${one}`)
      .join('\n');
    expect(refused(list)).toContain('it was a list');
    expect(refused(list, { rules: [{ kind: 'bullets' }] })).toBe('');
    for (const bullet of ['- Turned out it was a day old.', '4) Checked the board each day.']) {
      expect(refused(`${list}\n${bullet}`, { rules: [{ kind: 'bullets' }] }), bullet).toBe('');
    }
    const numbered = [...GOOD.split('. '), 'The rest went on the board as usual.']
      .map((one, at) => `${String(at + 1)}. ${one}`)
      .join('\n');
    const resume = 'Fleet Planner at Kelpline.';
    expect(refused(numbered, { rules: [{ kind: 'bullets' }], resume })).toBe('');
    expect(
      refused(`${numbered}\n6. We ran 45.`, { rules: [{ kind: 'bullets' }], resume }),
    ).toContain('“45”');
    expect(refused(`${GOOD} That was at [pier name].`)).toContain('words in brackets');
    expect(refused('')).toContain('it was empty');
  });

  it('isn’t, where it reads as a machine’s', () => {
    const said = `${GOOD} This taught me the importance of communication — and that’s why I always ensure efficient collaboration.`;
    expect(refused(said)).toContain('it read as a machine’s');
  });

  it('has nobody a he or a she that they never said was one', () => {
    expect(fitOf(`${GOOD} He was fine with it.`, ASKED).words).toContain('They were fine with it.');
  });

  it('is plain text, with curly apostrophes and one empty line between paragraphs', () => {
    expect(
      fitOf(`"**At Kelpline**  it's all on\tthe board.\n\n\n\nBoth boats."`, ASKED).words,
    ).toBe('At Kelpline it’s all on the board.\n\nBoth boats.');
    expect(fitOf("L'horaire est au mur.", { ...ASKED, language: 'fr' }).words).toBe(
      'L’horaire est au mur.',
    );
  });

  it('counts a line of the resume, a length that’s off and a thin answer against it', () => {
    const { against } = fitOf(GOOD, ASKED);
    const line = `${GOOD} I planned 28 crossings a week across four piers with Ropebook.`;
    expect(fitOf(line, ASKED).against).toBeGreaterThan(against + 1);
    expect(fitOf(GOOD, { ...ASKED, length: [20, 30] }).against).toBeGreaterThan(against + 1);
    expect(fitOf(GOOD, { ...ASKED, length: [90, 120] }).against).toBeGreaterThan(against + 4);
    expect(isGoodAsIs(GOOD, { ...ASKED, length: [90, 120] })).toBe(false);
  });

  it('counts a phrase only an AI would write against one that can still be shown', () => {
    const said = `${GOOD} That’s when I knew the list had to change.`;
    const plainly = `${GOOD} After that the list had to change for everyone.`;
    expect(refused(said)).toBe('');
    expect(fitOf(said, ASKED).against).toBeGreaterThan(fitOf(plainly, ASKED).against);
  });

  it('lets a short answer be short, where nothing happened to tell', () => {
    const steps = ASKED.steps.slice(0, 1);
    const short = 'The big crossings go on the board first.';
    expect(fitOf(short, { ...ASKED, steps }).against).toBeLessThan(fitOf(short, ASKED).against - 1);
  });

  it('never is, as it is, where it can’t be shown', () => {
    expect(isGoodAsIs(`${GOOD} We ran 45 crossings.`, ASKED)).toBe(false);
  });
});
