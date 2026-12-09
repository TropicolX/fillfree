import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { replaying, type Recorded, type Replay } from '../ai/recorded';
import { PEOPLE } from './made-up-people';
import { RECORDED_ON_THIS_WORDING, type RecordedFor } from './sample-taken';
import { JUDGE_MODEL, toJudge, whoseWriting } from './whose-writing';

/*
 * Replayed: the blind judge's answers on whose writing each answer code took is, as
 * it gave them live (`sample-drafts.live.test.ts`), for SPEC 4.14's pass mark to hold with no key:
 * the right person 8 times in 10 or more. Its requests hold the answers, so when the drafts or the
 * cards are recorded again, so is the judge.
 */

const read = (file: string): unknown =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8'));
const RECORDED = {
  bank: read('fixtures/sample-drafts.json') as RecordedFor,
  cards: read('fixtures/sample-card-drafts.json') as RecordedFor,
};
const JUDGED = read('fixtures/whose-writing.json') as readonly Recorded[];

/** SPEC 4.14's pass mark. */
const PASS_MARK = 0.8;

/*
 * How many of each person's answers the judge named them for when it was recorded, of how many:
 * 41 of 44. The three it got wrong are Dana's: a story she tells with "we" in everyday American
 * English, which it took for Tomás's, who writes the same way; her Spanish why answer, from two
 * chips and no line of her own, which her English writing can't show a voice in, for Ines's; and
 * her opinion answer, a line or two of fragments, for Nell's, who writes short.
 */
const RIGHT: Readonly<Record<string, readonly [number, number]>> = {
  Nell: [12, 12],
  Dana: [8, 11],
  Ines: [10, 10],
  Tomás: [11, 11],
};

describe.runIf(RECORDED_ON_THIS_WORDING)('the blind judge of whose writing each answer is', () => {
  let replay: Replay;
  const judged: { readonly who: string; readonly named: string }[] = [];
  beforeAll(async () => {
    replay = replaying(JUDGED);
    const answers = await toJudge(PEOPLE, RECORDED);
    for (const [at, { who, words }] of answers.entries()) {
      const named = await whoseWriting(replay, PEOPLE, words, at).then(
        (answer) => answer.named,
        () => '',
      );
      judged.push({ who, named });
    }
  });

  it('sends every request as it was sent live, and no other', () => {
    expect(replay.problems).toEqual([]);
    expect(replay.remaining()).toBe(0);
  });

  it('ran on a model other than the one that wrote the answers', () => {
    const writers = new Set(
      [...Object.values(RECORDED.bank), ...Object.values(RECORDED.cards)]
        .flat()
        .map(({ model }) => model),
    );
    for (const { model } of JUDGED) {
      expect(model.startsWith(JUDGE_MODEL), model).toBe(true);
      expect(writers.has(model), model).toBe(false);
    }
  });

  it('names the right person 8 times in 10 or more', () => {
    const right = judged.filter(({ who, named }) => named === who).length;
    expect(right / judged.length).toBeGreaterThanOrEqual(PASS_MARK);
  });

  it('names each person as often as it did when it was recorded', () => {
    const counts = Object.fromEntries(
      PEOPLE.map(({ name }) => {
        const theirs = judged.filter(({ who }) => who === name);
        return [name, [theirs.filter(({ named }) => named === name).length, theirs.length]];
      }),
    );
    expect(counts).toEqual(RIGHT);
  });
});
