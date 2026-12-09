import { describe, expect, it } from 'vitest';
import { scriptedProvider } from '../ai/scripted-provider';
import { byQuestion, sharedWording } from './shared-wording';
import type { ToJudge } from './whose-writing';

const WHY = 'Why do you want to work at Copperline?';
const HOW = 'How do you plan your week?';

const ANSWERS: readonly ToJudge[] = [
  {
    who: 'Ada',
    asked: WHY,
    words: 'The tools are a joy to use, and the team ships every week.',
    theirs: 'The tools are a joy. The team.',
  },
  { who: 'Ada', asked: HOW, words: 'I plan on Mondays with a list on paper.', theirs: '' },
  {
    who: 'Ben',
    asked: WHY,
    words: 'The tools are a joy to use. I want to help build them.',
    theirs: 'The tools are a joy to use.',
  },
  {
    who: 'Cal',
    asked: WHY,
    words: 'Copperline’s maps got me through my first city move.',
    theirs: 'Their maps.',
  },
];

const found = (...shared: { wording: string; in: string[] }[]) => ({ value: { shared } });

/** What the judge found and read for WHY's answers, given it answered `answer`. */
async function judged(at: number, answer = found()) {
  const judge = scriptedProvider([answer]);
  const shared = await sharedWording(judge, byQuestion(ANSWERS)[0] ?? [], at);
  const read = judge.requests[0]?.messages.map(({ content }) => content).join('\n') ?? '';
  return { shared, read };
}

describe('byQuestion', () => {
  it('gathers the answers to each question more than one person answered, in order', () => {
    expect(byQuestion(ANSWERS).map((answers) => answers.map(({ who }) => who))).toEqual([
      ['Ada', 'Ben', 'Cal'],
    ]);
  });
});

describe('sharedWording', () => {
  it('reads the question and every answer to it under a letter, with no names', async () => {
    const { read } = await judged(0);
    expect(read).toContain(`The question: ${WHY}`);
    expect(read).toContain(`Answer A:\n\n${ANSWERS[0]?.words ?? ''}`);
    expect(read).toContain(`Answer B:\n\n${ANSWERS[2]?.words ?? ''}`);
    expect(read).toContain(`Answer C:\n\n${ANSWERS[3]?.words ?? ''}`);
    expect(read).not.toContain(ANSWERS[1]?.words);
    for (const who of ['Ada', 'Ben', 'Cal']) expect(read).not.toContain(who);
  });

  it('says whose answers the wording it found is in, by the letters it gave', async () => {
    const wording = 'The tools are a joy to use';
    expect((await judged(0, found({ wording, in: ['A', 'B'] }))).shared).toEqual([
      { asked: WHY, wording, between: ['Ada', 'Ben'] },
    ]);
  });

  it('turns the letters round, the first answer B for the next question', async () => {
    const { read, shared } = await judged(1, found({ wording: 'joy to use', in: ['B', 'C'] }));
    expect(read).toContain(`Answer B:\n\n${ANSWERS[0]?.words ?? ''}`);
    expect(shared.map(({ between }) => between)).toEqual([['Ada', 'Ben']]);
  });

  it('keeps no wording it found in one person’s answer, or under a letter no one’s is', async () => {
    const { shared } = await judged(
      0,
      found({ wording: 'ships', in: ['A'] }, { wording: 'x', in: ['C', 'D'] }),
    );
    expect(shared).toEqual([]);
  });

  it('keeps no wording every one of them gave fillfree themselves', async () => {
    const { shared } = await judged(0, found({ wording: 'The Tools are a joy', in: ['A', 'B'] }));
    expect(shared).toEqual([]);
  });

  it('asks nothing where there are no answers', async () => {
    const judge = scriptedProvider([]);
    expect(await sharedWording(judge, [], 0)).toEqual([]);
    expect(judge.requests).toEqual([]);
  });
});
