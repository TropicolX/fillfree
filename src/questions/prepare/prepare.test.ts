import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider, type ScriptStep } from '../../ai/scripted-provider';
import { prepareQuestion, prepareTask, type ModelPrepared, type Prepared } from './prepare';

/** The person's AI, as a script, and how a page asks it for a task. */
function theirAi(steps: ScriptStep[]) {
  const provider = scriptedProvider(steps);
  const ask = (task: Task<ModelPrepared>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    });
  const sent = (at = 0) => (provider.requests[at]?.messages ?? []).map(({ content }) => content);
  return { provider, ask, sent };
}

const QUESTION = 'How do you plan the crossings for a busy week?';
const STEP = {
  prompt: 'At Kelpline, how did the week get planned?',
  many: true,
  choices: [
    { name: 'the big crossings go on the board first', scene: '' },
    { name: 'the skippers see it before anyone else', scene: '' },
  ],
};
const SCENE = {
  prompt: 'Which of these happened?',
  many: false,
  choices: [
    {
      name: 'The tide table was old',
      scene: 'Two boats were down for low water. I rang the harbour.',
    },
    {
      name: 'Two boats, one berth',
      scene: 'The list had them both on the north pier. I moved one.',
    },
  ],
};
const MODEL: ModelPrepared = {
  kind: 'how-you-work',
  wants: ['how the week is planned'],
  steps: [STEP, SCENE],
};

describe('a question made ready', () => {
  it('asks their AI once, with the job, the posting, their resume and the question as data', async () => {
    const { provider, ask, sent } = theirAi([{ value: MODEL }]);
    const prepared = await prepareQuestion(QUESTION, ask, {
      job: 'Dock Scheduler',
      company: 'Harbour Ferries',
      posting: 'You will plan crossings.',
      resume: 'Fleet Planner at Kelpline.',
      others: [QUESTION, 'How do you deal with a late boat?'],
    });

    expect(prepared).toEqual({
      kind: 'how-you-work',
      steps: [
        { prompt: STEP.prompt, many: true, choices: STEP.choices.map(({ name }) => ({ name })) },
        SCENE,
      ],
    });
    expect(provider.requests).toHaveLength(1);
    const [system = '', asked = ''] = sent();
    for (const words of [
      QUESTION,
      'Dock Scheduler, at Harbour Ferries',
      'You will plan crossings.',
      'Fleet Planner at Kelpline.',
      'How do you deal with a late boat?',
    ]) {
      expect(asked, words).toContain(words);
      expect(system, words).not.toContain(words);
    }
  });

  it('sends nothing where there’s nothing: no job, resume or other question', async () => {
    const { ask, sent } = theirAi([{ value: MODEL }]);
    await prepareQuestion(QUESTION, ask);
    expect(sent()[1]?.match(/<page_content/g)).toHaveLength(1);
    expect(sent()[1]).not.toContain('The other questions');
  });

  it('asks for another kind of scene at each question, and says where it’s asked a second time', async () => {
    const { ask, sent } = theirAi([{ value: MODEL }, { value: MODEL }]);
    const others = [QUESTION, QUESTION];
    await prepareQuestion(QUESTION, ask, { others, at: 0 });
    await prepareQuestion(QUESTION, ask, { others, at: 1 });
    expect(sent(0)[1]).toContain('a choice between two ways of doing it');
    expect(sent(0)[1]).not.toContain('this is the second time');
    expect(sent(1)[1]).toContain('something that kept going wrong');
    expect(sent(1)[1]).toContain('this is the second time');
  });

  it('has its taps in the language the answer will be in', async () => {
    const { ask, sent } = theirAi([{ value: MODEL }, { value: MODEL }]);
    await prepareQuestion('Wie planst du die Überfahrten für eine volle Woche?', ask);
    await prepareQuestion(QUESTION, ask);
    expect(sent(0)[1]).toContain('German');
    expect(sent(1)[1]).not.toContain('German');
  });

  it('has no steps where another card asks it, whatever their AI gave', async () => {
    for (const kind of ['why', 'opinion', 'about-you', 'sensitive'] as const) {
      const { ask } = theirAi([{ value: { ...MODEL, kind } }]);
      expect(await prepareQuestion(QUESTION, ask), kind).toEqual({ kind, steps: [] });
    }
  });

  it('never sends one whose wording says another card asks it', async () => {
    for (const [question, kind] of [
      ['What are your salary expectations?', 'sensitive'],
      ['Will you now or in the future need sponsorship?', 'sensitive'],
      ['Why do you want to work at Harbour Ferries?', 'why'],
    ] as const) {
      const { provider, ask } = theirAi([{ value: { ...MODEL, kind: 'factual' } }]);
      const about = { resume: 'Fleet Planner at Kelpline.' };
      expect(await prepareQuestion(question, ask, about), question).toEqual({ kind, steps: [] });
      expect(provider.requests, question).toHaveLength(0);
    }
  });

  it('may offer a number the question or their resume has', async () => {
    const steps = [
      { ...STEP, choices: [...STEP.choices, { name: 'all 28 crossings on one list', scene: '' }] },
    ];
    const offered = async (resume: string) => {
      const { ask } = theirAi([{ value: { ...MODEL, steps } }]);
      return (await prepareQuestion(QUESTION, ask, { resume }))?.steps[0]?.choices.length;
    };
    expect(await offered('Planned 28 crossings a week.')).toBe(3);
    expect(await offered('Planned the crossings.')).toBe(2);
  });

  it('is nothing where the request fails', async () => {
    const { ask } = theirAi([{ error: new ProviderError('unavailable', 'Gone.') }]);
    expect(await prepareQuestion(QUESTION, ask)).toBeUndefined();
  });

  it('goes to their best AI, as “Prepare a question”, and sends no more than it can take', () => {
    const task = prepareTask(QUESTION, { resume: 'a'.repeat(50_000), posting: 'b'.repeat(50_000) });
    expect(task.name).toBe('prepare a question');
    expect(task.needs).toMatchObject({ best: true, structured: true });
    expect(task.needs.inputTokens).toBeLessThan(8_000);
  });
});

describe('a question’s first step, while the second is still being written', () => {
  /** What the card has of the first: as it's tapped. */
  const FIRST = {
    prompt: STEP.prompt,
    many: true,
    choices: STEP.choices.map(({ name }) => ({ name })),
  };
  const opening = (kind: string, step: unknown = STEP) =>
    `{"kind":"${kind}","wants":["how the week is planned"],"steps":[${JSON.stringify(step)}`;
  const rest = (...steps: unknown[]) =>
    `${steps.map((step) => `,${JSON.stringify(step)}`).join('')}]}`;

  /** Prepares a question from an answer typed in these pieces, and what's given before its end. */
  async function typing(...typed: string[]) {
    const { ask } = theirAi([{ typed }]);
    const given: Prepared[] = [];
    const all = await prepareQuestion(QUESTION, ask, {}, (first) => given.push(first));
    return { given, all };
  }

  it('is given as soon as it’s whole, once, with more on its way', async () => {
    const start = opening('how-you-work');
    const { given, all } = await typing(
      start.slice(0, 90),
      start.slice(90),
      ',{"prompt":"Which of',
      rest(SCENE).slice(',{"prompt":"Which of'.length),
    );
    expect(given).toEqual([{ kind: 'how-you-work', steps: [FIRST], isMore: true }]);
    expect(all).toEqual({ kind: 'how-you-work', steps: [FIRST, SCENE] });
  });

  it('comes before the second is there at all', async () => {
    const { ask } = theirAi([
      { typed: [opening('how-you-work'), new Promise<string>(() => undefined)] },
    ]);
    const first = await new Promise<Prepared>((given) => {
      void prepareQuestion(QUESTION, ask, {}, given);
    });
    expect(first.steps).toEqual([FIRST]);
  });

  it('isn’t given where it can’t be shown, another card asks it, or its kind isn’t one', async () => {
    const poster = { ...STEP, choices: [{ name: 'I ensure quality', scene: '' }] };
    const refused = await typing(opening('how-you-work', poster), rest(SCENE));
    expect(refused).toEqual({ given: [], all: { kind: 'how-you-work', steps: [SCENE] } });
    const why = await typing(opening('why'), rest(SCENE));
    expect(why).toEqual({ given: [], all: { kind: 'why', steps: [] } });
    const { ask } = theirAi([
      { typed: [opening('how-they-work'), new Promise<string>(() => undefined)] },
    ]);
    const given: Prepared[] = [];
    void prepareQuestion(QUESTION, ask, {}, (first) => given.push(first));
    await new Promise((done) => setTimeout(done, 20));
    expect(given).toEqual([]);
  });

  it('stays as it was given where the answer fails after it, or comes again another way', async () => {
    /** Cut short once the first is whole, as it's asked again or not. */
    const cut = (kind: 'overloaded' | 'refused') => {
      const end = Promise.reject(new ProviderError(kind, 'Cut short.'));
      end.catch(() => undefined);
      return { typed: [opening('how-you-work'), end] };
    };
    const again = { ...STEP, prompt: 'Who sees the plan?' };
    const { ask } = theirAi([
      cut('overloaded'),
      { value: { ...MODEL, kind: 'factual', steps: [again, SCENE] } },
    ]);
    const given: Prepared[] = [];
    const all = await prepareQuestion(QUESTION, ask, {}, (first) => given.push(first));
    expect(given).toHaveLength(1);
    expect(all).toEqual({ kind: 'how-you-work', steps: [FIRST, SCENE] });

    // Its own first isn't one to offer, and what follows it still is, and no more than that.
    const refused = { ...STEP, prompt: 'x'.repeat(400) };
    const steps = [refused, SCENE, again];
    const partly = theirAi([cut('overloaded'), { value: { ...MODEL, steps } }]);
    expect(await prepareQuestion(QUESTION, partly.ask, {}, () => undefined)).toEqual({
      kind: 'how-you-work',
      steps: [FIRST, SCENE],
    });

    const fails = theirAi([cut('refused')]);
    expect(await prepareQuestion(QUESTION, fails.ask, {}, () => undefined)).toEqual({
      kind: 'how-you-work',
      steps: [FIRST],
    });
  });

  it('is asked for only where there’s somebody to show it to', async () => {
    const { ask, provider } = theirAi([{ value: MODEL }, { value: MODEL }]);
    await prepareQuestion(QUESTION, ask);
    await prepareQuestion(QUESTION, ask, {}, () => undefined);
    expect(provider.requests.map((request) => 'onText' in request)).toEqual([false, true]);
  });
});
