import { describe, expect, it } from 'vitest';
import { ProviderError } from '../../ai/errors';
import { runTask, type Task } from '../../ai/run-task';
import { scriptedProvider } from '../../ai/scripted-provider';
import { BankEntry } from '../../bank/entry';
import type { Answering, Told } from '../write';
import { tellingOf, tellsStory, tellStory } from './tell';
import type { Sentence } from './telling';

/* A story they've told, written as an answer (SPEC 4.14), on a made-up deckhand's own words. */

const WORDS =
  'Nobody was down to open the ramp on Friday night. I asked the day crew who could stay and we swapped two of the breaks. It sailed on the hour.';
const QUESTION = 'Tell us about a time you kept something on track.';

function entry(fields: Record<string, unknown> = {}): Told {
  return BankEntry.parse({
    id: 'story-1',
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    words: WORDS,
    ...fields,
  }) as Told;
}

const answering = (more: Partial<Answering> = {}, fields: Record<string, unknown> = {}) => ({
  question: QUESTION,
  entry: entry(fields),
  ...more,
});

const say = (text: string, part?: number): Sentence => ({
  text,
  from: [1],
  added: '',
  without: '',
  instead: [],
  ...(part === undefined ? {} : { part }),
});
const GOOD = {
  sentences: [
    say('Nobody was down to open the ramp on Friday night.'),
    say('I asked the day crew who could stay and we swapped two of the breaks.'),
    say('It sailed on the hour, which I was glad about.'),
  ],
};
const MADE_UP = { sentences: [...GOOD.sentences.slice(0, 2), say('My manager was impressed.')] };

/** The answer from an AI that says each of these in turn, and what it was asked each time. */
async function told(from: Answering, ...said: readonly unknown[]) {
  const provider = scriptedProvider(
    said.map((one) =>
      one instanceof ProviderError ? { error: one } : { value: { fits: true, ...(one as object) } },
    ),
  );
  const answer = await tellStory(from, <T>(task: Task<T>) =>
    runTask(task, {
      connected: [provider],
      log: { record: () => Promise.resolve() },
      retry: { sleep: () => Promise.resolve(), random: () => 0 },
    }),
  );
  return { answer, asked: provider.requests.map(({ messages }) => messages[1]?.content ?? '') };
}

describe('what’s told as a story', () => {
  it('is a story of theirs, whole', () => {
    expect(tellsStory(answering())).toBe(true);
    expect(tellsStory(answering({ question: 'What went well? Answer in bullet points.' }))).toBe(
      true,
    );
    for (const [other, why] of [
      [answering({}, { shelf: 'how-i-work' }), 'a note on how they work'],
      [answering({ tone: 'brief and positive' }), 'one said again in a tone'],
      [answering({ theirParts: [{ part: 'Why?', words: 'I like it.' }] }), 'one with a part apart'],
      [answering({ leftToThem: ['Why?'] }), 'one with a part left to them'],
    ] as const)
      expect(tellsStory(other), why).toBe(false);
  });
});

describe('what a story is told from', () => {
  it('is their words, what they confirmed that those don’t say, and how it ended', () => {
    const { facts } = tellingOf(
      answering(
        {},
        {
          facts: [
            { id: 'f1', text: 'swapped two of the breaks', confirmed: true },
            { id: 'f2', text: 'four deckhands stayed', confirmed: true },
            { id: 'f3', text: 'two of them were new', confirmed: false },
          ],
          taps: ['It didn’t work and I learned something'],
        },
      ),
    );
    expect(facts).toEqual([
      { tells: 'said', text: WORDS },
      { tells: 'detail', text: 'four deckhands stayed' },
      { tells: 'ended', text: 'It didn’t work' },
    ]);
  });

  it('is never a private one', () => {
    expect(() => tellingOf(answering({}, { private: true }))).toThrow('never sent');
  });

  it('has the parts a story answers, where it was, and when', () => {
    const { parts, where, also } = tellingOf(
      answering(
        { question: 'Tell us about a time it went wrong. What did you do, and how did it end?' },
        {
          where: { kind: 'job', name: 'Kelp Ferries' },
          when: { start: '2023', end: '2023' },
        },
      ),
    );
    expect(parts).toEqual(['What did you do', 'How did it end?']);
    expect(where).toBe('Kelp Ferries');
    expect(also?.join('\n')).toContain('When: 2023');
  });

  it('shows two more stories at most, never this one nor a private one', () => {
    const story = (id: string, more: Record<string, unknown> = {}) =>
      entry({ id, words: `Story ${id}.`, ...more });
    const { stories } = tellingOf(
      answering({
        shown: {
          stories: [
            story('story-1'),
            story('a', { private: true }),
            story('b'),
            story('c'),
            story('d'),
          ],
        },
      }),
    );
    expect(stories).toEqual(['Story b.', 'Story c.']);
  });

  it('says no name and no sum, in the story, their other stories or the answers beside it', () => {
    const { facts, stories, beside, unsent } = tellingOf(
      answering(
        {
          shown: {
            stories: [entry({ id: 'b', words: 'My manager Femi gave me £42,000 to spend.' })],
            beside: ['My manager Femi asked me to stay on £42,000.'],
          },
        },
        { words: 'My manager Femi was off, so I spent the £42,000 on a ramp.' },
      ),
    );
    const sent = JSON.stringify([facts, stories, beside]);
    expect(sent).not.toContain('Femi');
    expect(sent).not.toContain('42,000');
    expect(sent).toContain('My manager');
    // Kept for code, which is never sent.
    expect(unsent?.theirs).toContain('£42,000');
  });

  it('is told in another order each time, and told close where that’s how they like it', () => {
    const first = tellingOf(answering()).shape.id;
    const next = tellingOf(answering({ shown: { used: [first] } })).shape.id;
    expect(next).not.toBe(first);
    expect(tellingOf(answering({ polish: 'close' })).isClose).toBe(true);
    expect(tellingOf(answering({ polish: 'polish' })).isClose).toBe(false);
  });
});

describe('a story as an answer', () => {
  it('is the best of three, in one request', async () => {
    const { answer, asked } = await told(answering(), { versions: [MADE_UP, GOOD] });
    expect(answer).toEqual({
      ok: true,
      words: GOOD.sentences.map(({ text }) => text).join(' '),
      broken: [],
      shape: tellingOf(answering()).shape.id,
      left: [],
    });
    expect(asked).toHaveLength(1);
  });

  it('is asked for once more where none can be taken, saying what was wrong', async () => {
    const { answer, asked } = await told(
      answering(),
      { versions: [MADE_UP, MADE_UP] },
      { versions: [GOOD] },
    );
    expect(answer).toMatchObject({ ok: true });
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('- “manager”: nobody like that was in it\n');
    // Once, though two versions had it, and whether it fits is asked no more.
    expect(asked[1]?.match(/nobody like that was in it/g)).toHaveLength(1);
    expect(asked[1]).not.toContain('"fits"');
  });

  it('is none after two tries, and none where the second fails', async () => {
    const none = { ok: false, why: 'none good enough' };
    const twice = await told(answering(), { versions: [MADE_UP] }, { versions: [MADE_UP] });
    expect(twice.answer).toEqual(none);
    expect(twice.asked).toHaveLength(2);
    const failed = await told(
      answering(),
      { versions: [MADE_UP] },
      new ProviderError('unavailable', 'down'),
    );
    expect(failed.answer).toEqual(none);
  });

  it('is nothing at all where the first request fails', async () => {
    const { answer } = await told(answering(), new ProviderError('unavailable', 'down'));
    expect(answer).toBeUndefined();
  });

  it('is no answer where their AI says the story isn’t one', async () => {
    const { answer, asked } = await told(answering(), { fits: false, versions: [] });
    expect(answer).toEqual({ ok: false, why: 'not an answer to it' });
    expect(asked).toHaveLength(1);
  });

  it('is the best that breaks a rule and nothing else, with the rule, where all do', async () => {
    const short = answering({ question: `${QUESTION} (10 words max)` });
    const { answer } = await told(short, { versions: [MADE_UP, GOOD] }, { versions: [GOOD] });
    expect(answer).toMatchObject({
      ok: true,
      words: GOOD.sentences.map(({ text }) => text).join(' '),
      broken: [expect.anything()],
    });
  });

  it('has the parts nothing they said answers, for them to add', async () => {
    const question = `${QUESTION} What did you do, how did it end, and what would you change?`;
    const parts = [1, 1, 2];
    const { answer } = await told(answering({ question }), {
      versions: [
        { sentences: GOOD.sentences.map((one, at) => ({ ...one, part: parts[at] ?? 1 })) },
      ],
    });
    expect(answer).toMatchObject({ ok: true, left: ['What would you change?'] });
  });
});
