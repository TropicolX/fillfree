import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { answerTapped, lengthOf, tappedOf, type AnswerFrom } from './answer';
import { orderFor } from './tapped';

/** The person's AI, as a script, and what it was sent. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps);
  const ask = <T>(task: Task<T>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  const sent = (at = 0) => provider.requests[at]?.messages.map(({ content }) => content) ?? [];
  return { provider, ask, sent };
}

const QUESTION = 'How do you plan the crossings for a busy week?';
const SCENE =
  'Two boats were down for the north berth and nobody had noticed. The list on the wall was a day old, so I rang the skipper and moved one of them.';
const FROM: AnswerFrom = {
  question: QUESTION,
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
  resume: 'Fleet Planner at Kelpline. Planned 28 crossings a week.',
};
const GOOD =
  'At Kelpline the big crossings went on the board first, and the skippers saw the plan before anyone else did. They’d tell me what wouldn’t work, and I’d move things about till it did.\n\nOne week there were two boats down for the north berth and nobody had noticed. Turned out the list on the wall was a day old. I rang the skipper and moved one of them.';
const MADE_UP = `${GOOD} We ran 45 crossings that week.`;
const answers = (...given: string[]) => ({ versions: given.map((answer) => ({ answer })) });

describe('an answer from what somebody tapped', () => {
  it('is their AI’s, from the question, what they gave, their resume and the job as data', async () => {
    const { provider, ask, sent } = theirAi([{ value: answers(GOOD, GOOD) }]);
    const answer = await answerTapped(
      {
        ...FROM,
        job: { title: 'Dock Scheduler', company: 'Harbour Ferries', posting: 'Plan crossings.' },
        beside: ['I started on the ferries at sixteen.'],
        voice: ['short sentences'],
      },
      ask,
    );

    expect(answer).toEqual({ ok: true, words: GOOD, broken: [] });
    expect(provider.requests).toHaveLength(1);
    const [system = '', asked = ''] = sent();
    for (const words of [
      QUESTION,
      'the big crossings go on the board first',
      `Two boats, one berth: ${SCENE}`,
      'Planned 28 crossings a week.',
      'Dock Scheduler, at Harbour Ferries',
      'Plan crossings.',
      'I started on the ferries at sixteen.',
      'short sentences',
    ]) {
      expect(asked, words).toContain(words);
      expect(system, words).not.toContain(words);
    }
  });

  it('gives what they typed apart from what they tapped, and says what they skipped', async () => {
    const { ask, sent } = theirAi([{ value: answers(GOOD) }]);
    const [first] = FROM.steps;
    await answerTapped(
      {
        ...FROM,
        steps: [
          ...(first === undefined ? [] : [{ ...first, typed: ' I do the tides myself ' }]),
          { prompt: 'Who reads it?', tapped: [], typed: 'the skippers' },
          { prompt: 'Which of these happened?', tapped: [] },
        ],
      },
      ask,
    );
    expect(sent()[1]).toContain('- in their own words: I do the tides myself\n');
    expect(sent()[1]?.match(/they skipped this/g)).toHaveLength(1);
    expect(sent()[1]).toContain('Which of these happened?\n- (they skipped this)');
  });

  it('shows the first that’s good as it is, without waiting for the other', async () => {
    const { ask } = theirAi([
      {
        typed: [
          `{"versions":[{"answer":${JSON.stringify(GOOD)}},`,
          new Promise<string>(() => undefined),
        ],
      },
    ]);
    expect(await answerTapped(FROM, ask)).toMatchObject({ ok: true, words: GOOD });
  });

  it('waits for the other where the first has something they never gave', async () => {
    const [first = '', second = ''] = [MADE_UP, GOOD].map((answer) => JSON.stringify({ answer }));
    const { provider, ask } = theirAi([{ typed: [`{"versions":[${first},`, `${second}]}`] }]);
    expect(await answerTapped(FROM, ask)).toMatchObject({ ok: true, words: GOOD });
    expect(provider.requests).toHaveLength(1);
  });

  it('takes the one with least against it, where neither is good as it is', async () => {
    const clipped = GOOD.split('\n\n')[1] ?? '';
    const long = `${GOOD} ${'And the board was there for anyone to look at, all day. '.repeat(14)}`;
    const { ask } = theirAi([{ value: answers(long, clipped) }]);
    expect(await answerTapped(FROM, ask)).toMatchObject({ ok: true, words: clipped });
  });

  it('asks once more where neither can be shown, saying what was wrong, and then no more', async () => {
    const again = theirAi([{ value: answers(MADE_UP, MADE_UP) }, { value: answers(GOOD) }]);
    expect(await answerTapped(FROM, again.ask)).toMatchObject({ ok: true, words: GOOD });
    expect(again.sent(0)[1]).not.toContain('couldn’t be used');
    expect(again.sent(1)[1]).toContain('“45”: they gave no such number');

    const never = theirAi([{ value: answers(MADE_UP) }, { value: answers(MADE_UP) }]);
    expect(await answerTapped(FROM, never.ask)).toEqual({ ok: false, why: 'none good enough' });
    expect(never.provider.requests).toHaveLength(2);
  });

  it('is nothing where the request fails, and says none was good enough where the second does', async () => {
    const error = new ProviderError('unavailable', 'Gone.');
    expect(await answerTapped(FROM, theirAi([{ error }]).ask)).toBeUndefined();
    const { ask } = theirAi([{ value: answers(MADE_UP) }, { error }]);
    expect(await answerTapped(FROM, ask)).toEqual({ ok: false, why: 'none good enough' });
  });
});

describe('what code decides of it', () => {
  it('is how long it runs: at length, as a yes or a name with its context, or briefly', () => {
    expect(lengthOf(QUESTION, [])).toEqual([70, 120]);
    expect(lengthOf('Which tide tables have you used?', [])).toEqual([50, 90]);
    expect(lengthOf('Have you worked with Ropebook?', [])).toEqual([50, 90]);
    expect(lengthOf('Briefly, how do you plan a crossing?', [])).toEqual([30, 60]);
    expect(lengthOf('In two sentences, how do you plan a crossing?', [])).toEqual([30, 60]);
  });

  it('is shorter than that where they found the last one too long, and not for its tone', () => {
    expect(lengthOf(QUESTION, [], 'long')).toEqual([46, 78]);
    expect(lengthOf(QUESTION, [], 'formal')).toEqual([70, 120]);
    expect(tappedOf({ ...FROM, found: 'long' }).length).toEqual([46, 78]);
    // Than the last one, which a small box had cut short already.
    const small = [{ kind: 'most-characters', count: 300 }] as const;
    expect(lengthOf(QUESTION, small)).toEqual([36, 45]);
    expect(lengthOf(QUESTION, small, 'long')).toEqual([23, 29]);
    // A rule of the form still counts.
    const [least] = lengthOf(QUESTION, [{ kind: 'fewest-words', count: 200 }], 'long');
    expect(least).toBeGreaterThanOrEqual(200);
  });

  it.each([
    'How do you plan a crossing? (two sentences max)',
    'In 2–3 sentences, how do you plan a crossing?',
    'If you’ve planned crossings, please give brief details.',
    'How do you plan a crossing? Just a few sentences is fine.',
    'If you’ve planned crossings, please describe them in brief.',
    'Give a short summary of how you plan a crossing.',
    'Write a line on how you plan a crossing.',
  ])('is short where the question asks for it: %s', (question) => {
    expect(lengthOf(question, [])).toEqual([30, 60]);
  });

  it.each([
    'How do you handle a shift when you’re short-staffed?',
    'How do you plan when boats come in at short notice?',
    'How do you meet short deadlines?',
    'How do you brief a crew before a crossing?',
    'How do you run two lines of deckhands?',
    'How do you plan a crossing in a line of work with so many?',
  ])('isn’t short for a word that’s about the work: %s', (question) => {
    expect(lengthOf(question, [])).toEqual([70, 120]);
  });

  it('keeps within the question’s rules, its box and what the form says under it', () => {
    const most = (from: Partial<AnswerFrom>) => tappedOf({ ...FROM, ...from }).length[1];
    expect(most({})).toBe(120);
    expect(most({ maxLength: 300 })).toBeLessThan(50);
    expect(most({ hint: 'No more than 60 words, please.' })).toBeLessThan(60);
    expect(most({ question: `${QUESTION} In 60 words or less.` })).toBeLessThan(60);
    expect(
      tappedOf({ ...FROM, question: `${QUESTION} At least 200 words.` }).length[0],
    ).toBeGreaterThanOrEqual(200);
  });

  it('says the form’s rules that a length doesn’t carry, wherever the form gives them', async () => {
    const { ask, sent } = theirAi([{ value: answers(GOOD) }]);
    await answerTapped({ ...FROM, hint: 'Use bullet points. No more than 3 sentences.' }, ask);
    expect(sent()[1]).toContain('The form asks for bullet points');
    expect(sent()[1]).toContain('The form asks for 3 sentences at most');
  });

  it.each([
    ['formal', 'found it too formal'],
    ['long', 'found it too long'],
    ['much', 'too far from how they said it'],
  ] as const)('says what they found wrong with the last one: %s', async (found, said) => {
    const { ask, sent } = theirAi([{ value: answers(GOOD) }, { value: answers(GOOD) }]);
    await answerTapped({ ...FROM, found }, ask);
    await answerTapped(FROM, ask);
    expect(sent(0)[1]).toContain(said);
    expect(sent(0)[1]?.match(/They read the last one/g)).toHaveLength(1);
    expect(sent(1)[1]).not.toContain('They read the last one');
  });

  it('is which comes first, in another order at each of the form’s answers', async () => {
    expect([0, 1, 2, 3].map((at) => orderFor(QUESTION, at))).toEqual([
      'how first',
      'story first',
      'answer first',
      'how first',
    ]);
    const { ask, sent } = theirAi([{ value: answers(GOOD) }, { value: answers(GOOD) }]);
    await answerTapped({ ...FROM, at: 1 }, ask);
    expect(sent(0)[1]).toContain('what happened first, straight in');
    // With nothing that happened, there’s no order to tell it in.
    await answerTapped({ ...FROM, at: 1, steps: FROM.steps.slice(0, 1) }, ask);
    expect(sent(1)[1]).not.toContain('Tell it in this order');
  });

  it('never leaves “have you” or “walk me through” waiting behind a story', () => {
    for (const question of [
      'Have you worked with Ropebook or Knotwise?',
      'Walk me through a timetable you built.',
      'Which tide tables have you used?',
    ]) {
      expect([0, 1, 2, 3].map((at) => orderFor(question, at))).not.toContain('story first');
    }
  });

  it('is the language it’s in: the question’s, or else the posting’s', () => {
    const german = 'Wie planst du die Überfahrten für eine volle Woche?';
    expect(tappedOf({ ...FROM, question: german }).language).toBe('de');
    expect(tappedOf(FROM).language).toBe('en');
    const posting = 'Du planst die Überfahrten und sprichst jeden Tag mit der Mannschaft.';
    const job = { title: '', company: '', posting };
    expect(tappedOf({ ...FROM, question: 'Ropebook?', job }).language).toBe('de');
  });

  it('is said to their AI, which is sent no more than it can take and asked to think of nothing else', async () => {
    const { provider, ask, sent } = theirAi([{ value: answers(GOOD) }]);
    const question = 'Wie planst du die Überfahrten für eine volle Woche?';
    await answerTapped({ ...FROM, question, resume: 'a'.repeat(50_000) }, ask);
    expect(sent()[1]).toContain('German');
    expect(sent()[1]?.length).toBeLessThan(12_000);
    expect(provider.requests[0]?.thinking).toBe('off');
  });
});
