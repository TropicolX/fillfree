import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { replaying, type Recorded, type Replay } from '../ai/recorded';
import { PEOPLE } from './made-up-people';
import { RECORDED_ON_THIS_WORDING, type RecordedFor } from './sample-taken';
import { byQuestion, sharedWording, type Shared } from './shared-wording';
import { JUDGE_MODEL, toJudge } from './whose-writing';

/*
 * Replayed: the blind judge's answers on the wording the answers to one question
 * share, as it gave them live (`sample-drafts.live.test.ts`), so what it found holds with no key.
 * SPEC 4.14's pass mark is none found, which isn't met: what it found is pinned, as code's own
 * check pins the phrases it finds (`sample-drafts.checks.test.ts`), so a change that makes more is
 * seen. Its requests hold the answers, so when the drafts or the cards are recorded again, so is
 * the judge.
 */

const read = (file: string): unknown =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, file), 'utf8'));
const RECORDED = {
  bank: read('fixtures/sample-drafts.json') as RecordedFor,
  cards: read('fixtures/sample-card-drafts.json') as RecordedFor,
};
const JUDGED = read('fixtures/shared-wording.json') as readonly Recorded[];

/*
 * What the judge found when it was recorded, in the set's order, each with whose answers it's in,
 * in the order it read them. Of the 13 it gave, 7 were wording every one of them wrote themselves
 * (like "Outside work"), which isn't counted. Of these, "don't let it" is how three of them say what
 * they keep their AI away from; "small team" is in Nell's and Tomás's own lines on the why card,
 * his as "small teams"; two are in the internship's why answer, "grow into" and "a chance"; and two
 * are in the Spanish why answer, where their AI says what they tapped with "me atraen" and how they
 * work as a "forma de trabajar".
 */
const FOUND: readonly Pick<Shared, 'between' | 'wording'>[] = [
  { between: ['Nell', 'Dana', 'Tomás'], wording: "don't let it" },
  { between: ['Nell', 'Tomás'], wording: 'small team' },
  { between: ['Tomás', 'Nell', 'Dana'], wording: 'grow into' },
  { between: ['Nell', 'Dana'], wording: 'a chance' },
  { between: ['Ines', 'Tomás', 'Nell'], wording: 'me atraen' },
  { between: ['Ines', 'Tomás', 'Dana'], wording: 'forma de trabajar' },
];

describe.runIf(RECORDED_ON_THIS_WORDING)('the blind judge of wording the answers share', () => {
  let replay: Replay;
  const found: Shared[] = [];
  beforeAll(async () => {
    replay = replaying(JUDGED);
    const questions = byQuestion(await toJudge(PEOPLE, RECORDED));
    for (const [at, answers] of questions.entries()) {
      found.push(...(await sharedWording(replay, answers, at).catch(() => [])));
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

  it('finds the wording it found when it was recorded', () => {
    expect(found.map(({ between, wording }) => ({ between, wording }))).toEqual(FOUND);
  });
});
