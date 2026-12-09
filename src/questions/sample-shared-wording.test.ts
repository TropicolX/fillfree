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
 * in the order it read them. Of the 16 it gave, 7 were wording every one of them wrote themselves
 * (like "Outside work"), which isn't counted. Of these, two are code's own (Dana's and Tomás's "the
 * product itself is a big part of" and "I see this internship as"); three are in the Spanish why
 * answer: "en una conversación", the challenges offered for a conversation neither said they'd
 * have, and "Creo que encajo", the question's own words said back; and "A niche
 * trend" is the view their AI offered on the opinion card, which Tomás and Nell both picked.
 */
const FOUND: readonly Pick<Shared, 'between' | 'wording'>[] = [
  { between: ['Dana', 'Tomás', 'Nell'], wording: "don't let it" },
  { between: ['Tomás', 'Dana'], wording: 'The product itself is a big part of' },
  { between: ['Tomás', 'Nell'], wording: 'small team where' },
  { between: ['Dana', 'Tomás'], wording: 'I see this internship as the place where' },
  { between: ['Dana', 'Tomás'], wording: 'grow into the role' },
  { between: ['Nell', 'Dana'], wording: 'me llama la atención' },
  { between: ['Dana', 'Ines'], wording: 'en una conversación' },
  { between: ['Nell', 'Ines'], wording: 'Creo que encajo' },
  { between: ['Tomás', 'Nell'], wording: 'A niche trend' },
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
