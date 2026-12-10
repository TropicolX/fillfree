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

interface Quote {
  answer: string;
  written: string;
}

const found = (...shared: { wording: string; in: Quote[] }[]) => ({ value: { shared } });

/** Wording the judge found, quoted as it's written in each of the answers under `letters`. */
const quoted = (wording: string, ...letters: string[]) => ({
  wording,
  in: letters.map((answer) => ({ answer, written: wording })),
});

/** What the judge found and read for the answers to one question, given it answered `answer`. */
async function judged(
  at: number,
  answer = found(),
  answers = byQuestion(ANSWERS)[0] ?? [],
  names: readonly string[] = [],
) {
  const judge = scriptedProvider([answer]);
  const shared = await sharedWording(judge, answers, at, names);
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
    expect((await judged(0, found(quoted(wording, 'A', 'B')))).shared).toEqual([
      { asked: WHY, wording, between: ['Ada', 'Ben'] },
    ]);
  });

  it('turns the letters round, the first answer B for the next question', async () => {
    const { read, shared } = await judged(1, found(quoted('joy to use', 'B', 'C')));
    expect(read).toContain(`Answer B:\n\n${ANSWERS[0]?.words ?? ''}`);
    expect(shared.map(({ between }) => between)).toEqual([['Ada', 'Ben']]);
  });

  it('keeps no wording it found in one person’s answer, or under a letter no one’s is', async () => {
    const { shared } = await judged(0, found(quoted('ships', 'A'), quoted('x', 'C', 'D')));
    expect(shared).toEqual([]);
  });

  it('keeps no wording every one of them gave fillfree themselves', async () => {
    const { shared } = await judged(0, found(quoted('The Tools are a joy', 'A', 'B')));
    expect(shared).toEqual([]);
  });

  describe('held to what’s fillfree’s own', () => {
    const asked = 'Why Copperline Maps?';
    const names = ['Copperline Maps'];
    const said = (who: string, words: string, theirs: string): ToJudge => ({
      who,
      asked,
      words,
      theirs,
    });
    const quotes = (wording: string, ...written: string[]) => ({
      wording,
      in: written.map((one, at) => ({ answer: ['A', 'B'][at] ?? '', written: one })),
    });
    const sharedIn = async (answers: ToJudge[], ...shared: ReturnType<typeof quotes>[]) =>
      (await judged(0, found(...shared), answers, names)).shared;

    it('asks for the wording as each answer writes it, under its letter', async () => {
      const { read } = await judged(0, found(), [
        said('Ada', 'Maps.', ''),
        said('Ben', 'Maps.', ''),
      ]);
      expect(read).toContain('the wording as that answer writes it, word for word');
    });

    it('keeps none they each gave in their own words, as it quotes each answer', async () => {
      const answers = [
        said('Ada', 'A small team suits me.', 'A small team suits me.'),
        said('Ben', 'I like small teams where we test fast.', 'I like small teams.'),
      ];
      expect(await sharedIn(answers, quotes('small team', 'small team', 'small teams'))).toEqual(
        [],
      );
    });

    it('takes a quote with a word more than the wording as it', async () => {
      const answers = [
        said('Ada', 'A small team suits me.', 'A small team suits me.'),
        said('Ben', 'I like small friendly teams.', 'I like small friendly teams.'),
      ];
      const wording = 'small team';
      expect(await sharedIn(answers, quotes(wording, wording, 'small friendly teams'))).toEqual([]);
    });

    it('trusts no quote that isn’t in its answer', async () => {
      const answers = [
        said('Ada', 'A small team suits me.', 'A small team suits me.'),
        said('Ben', 'I like small crews where we test fast.', 'I like small teams.'),
      ];
      expect(await sharedIn(answers, quotes('small team', 'small team', 'small teams'))).toEqual([
        { asked, wording: 'small team', between: ['Ada', 'Ben'] },
      ]);
    });

    it('keeps none they each gave, whatever their answer made of it', async () => {
      const answers = [
        said('Ada', 'Outside work I sail.', 'Outside work I sail.'),
        said('Ben', 'Outside of work, I paint.', 'Outside work I paint.'),
      ];
      expect(
        await sharedIn(answers, quotes('Outside work', 'Outside work', 'Outside of work')),
      ).toEqual([]);
    });

    it('keeps none with one word of fillfree’s at most, the name and theirs taken out', async () => {
      const answers = [
        said('Ada', 'It’s the people at Copperline Maps.', 'The people'),
        said('Ben', 'The people at Copperline Maps, mostly.', 'Remote\nThe people'),
      ];
      const wording = 'the people at Copperline Maps';
      expect(await sharedIn(answers, quotes(wording, wording, wording))).toEqual([]);
    });

    it('takes the question’s words out as an answer says them back', async () => {
      const draws = 'What draws you to Copperline Maps?';
      const answers = [
        { ...said('Ada', 'The maps are what draws me to Copperline Maps.', ''), asked: draws },
        { ...said('Ben', 'That is what draws me to Copperline Maps.', ''), asked: draws },
      ];
      const wording = 'what draws me to Copperline Maps';
      expect(await sharedIn(answers, quotes(wording, wording, wording))).toEqual([]);
    });

    it('trusts no quote that’s a word of the wording, or other words of the answer', async () => {
      const answers = [
        said('Ada', 'It’s a chance to grow into planning.', 'A chance to grow into planning.'),
        said('Ben', 'The people. A chance to grow into the role.', 'Growth\nThe people'),
      ];
      const wording = 'a chance to grow into';
      const kept = [{ asked, wording, between: ['Ada', 'Ben'] }];
      expect(await sharedIn(answers, quotes(wording, wording, 'grow'))).toEqual(kept);
      expect(await sharedIn(answers, quotes(wording, wording, 'The people'))).toEqual(kept);
      expect(await sharedIn(answers, quotes(wording, wording, 'a chance'))).toEqual(kept);
    });

    it('keeps wording with two words of fillfree’s in a row', async () => {
      const answers = [
        said('Ada', 'It’s a chance to grow into planning.', 'Growth'),
        said('Ben', 'A chance to grow into the role.', 'Growth\nThe people'),
      ];
      const wording = 'a chance to grow into';
      expect(await sharedIn(answers, quotes(wording, wording, 'A chance to grow into'))).toEqual([
        { asked, wording, between: ['Ada', 'Ben'] },
      ]);
    });
  });

  it('asks nothing where there are no answers', async () => {
    const judge = scriptedProvider([]);
    expect(await sharedWording(judge, [], 0)).toEqual([]);
    expect(judge.requests).toEqual([]);
  });
});
