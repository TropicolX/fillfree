import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { replaying, type Recorded, type Replay } from '../ai/recorded';
import { runTask } from '../ai/run-task';
import { captureFor } from '../app/panel/capture';
import type { Card } from '../app/panel/cards';
import type { Ask } from '../writing/rewrite';
import {
  opinionDrafted,
  whyDrafted,
  WHY_QUESTIONS,
  type OpinionDrafted,
  type WhyDrafted,
} from './sample-card-drafting';
import { PEOPLE } from './made-up-people';
import { SAMPLE_QUESTIONS } from './sample-set';
import { RECORDED_ON_THIS_WORDING } from './sample-taken';

/*
 * Replayed: the set's why and opinion questions drafted for each made-up person
 * through their cards, with what their AI answered live (`sample-drafts.live.test.ts`, "cards got"),
 * so the checks on every answer run with no key. A request the drafting now sends otherwise fails
 * here: record them again with LIVE_CHECKS=1.
 */

const FIXTURE = resolve(import.meta.dirname, 'fixtures/sample-card-drafts.json');
const RECORDED = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Readonly<
  Record<string, readonly Recorded[]>
>;

const T = 'taken';

/*
 * What code made of each why card's draft, in the set's order. Two of the questions ask more than
 * why (how their education and experience fit an internship; challenges they've faced), which the
 * why card doesn't ask, so their AI fills that part with what they never said, or says nothing much
 * at length, and code takes it, for its own change; a note to them in brackets in its place isn't
 * taken. A card that gives little was said again and again, which the request asks not to.
 */
const WHY: Readonly<Record<string, readonly string[]>> = {
  Nell: [T, T, T, T],
  Dana: [T, T, T, T],
  Ines: [T, T, T, T],
  Tomás: [T, T, T, T],
};

/*
 * The opinion card's draft, from the view they picked and their line: Ines picked "Something
 * else", so hers is her line. Dana's and Tomás's lines, typed small, start their sentences with a
 * capital.
 */
const OPINION: Readonly<Record<string, string>> = {
  Nell: 'A viral trend, remade as a hands-on workshop. I’d rather show the real work than post about it.',
  Dana: 'Short-form video, reworked as an in-depth series. Mostly because it makes people actually stop scrolling and try something.',
  Ines: 'I am following the debate on how language models should cite their sources.',
  Tomás:
    'A short-video trend, turned into a live workshop. It is fun and people share it with their friends.',
};

const outcome = ({ checked }: WhyDrafted): string =>
  checked === undefined ? 'no answer' : checked.ok ? 'taken' : checked.why;

describe.runIf(RECORDED_ON_THIS_WORDING).each(PEOPLE)('$name, on the cards', (person) => {
  let replay: Replay;
  let why: WhyDrafted[];
  let opinion: OpinionDrafted;

  beforeAll(async () => {
    replay = replaying(RECORDED[person.name] ?? []);
    const ask: Ask = (task) =>
      runTask(task, { connected: [replay], log: { record: () => Promise.resolve() } });
    why = await whyDrafted(person, ask);
    opinion = await opinionDrafted(person, ask);
  });

  it('sends every request as it was sent live, and no other', () => {
    expect(replay.problems).toEqual([]);
    expect(replay.remaining()).toBe(0);
  });

  it('takes or refuses each why card’s draft as code did when it was recorded', () => {
    expect(why.map(({ question }) => question)).toEqual(WHY_QUESTIONS);
    expect(why.map(outcome)).toEqual(WHY[person.name]);
  });

  it('drafts the opinion card from the view they picked among their AI’s, and their line', () => {
    expect(opinion.views.length).toBeGreaterThanOrEqual(2);
    expect(opinion.words).toBe(OPINION[person.name]);
  });
});

describe('the set’s skill checks', () => {
  const inWords = (question: string): Card => ({
    id: 'e1',
    question,
    about: '',
    hint: '',
    why: '',
    ask: { with: 'words', lines: 'several', type: 'text' },
  });
  const cardFor = (question: string) =>
    captureFor(
      [inWords(question)],
      [],
      { profileId: null },
      [],
      undefined,
      undefined,
      () => 'skill-check',
    );

  it('get no card that drafts: a knowledge test is theirs, no other names a skill to rate, and two are lists', () => {
    const asked = SAMPLE_QUESTIONS.filter(({ kind }) => kind === 'skill-check');
    const words = asked.filter(({ field }) => field === 'text' || field === 'longText');
    expect(words).toHaveLength(3);
    for (const { asked: question } of words) expect(cardFor(question)).toBeUndefined();
    expect(asked.filter((each) => !words.includes(each)).map(({ field }) => field)).toEqual([
      'select',
      'select',
    ]);
    // A skill named for its level gets the card.
    expect(cardFor('What is your level of experience with SQL?')).toMatchObject({
      kind: 'skill-check',
    });
  });
});
