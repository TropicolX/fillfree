import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { replaying, type Recorded, type Replay } from '../ai/recorded';
import { runTask } from '../ai/run-task';
import { draftedAll, FROM_THE_BANK, type Drafted } from './sample-drafting';
import { PEOPLE } from './made-up-people';
import { RECORDED_ON_THIS_WORDING } from './sample-taken';

/*
 * Replayed: the set's questions drafted for each made-up person through fillfree's
 * own drafting, with what their AI answered live (`sample-drafts.live.test.ts`), so the checks on
 * every answer run with no key. A request the drafting now sends otherwise fails here: record them
 * again with LIVE_CHECKS=1.
 */

const FIXTURE = resolve(import.meta.dirname, 'fixtures/sample-drafts.json');
const RECORDED = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Readonly<
  Record<string, readonly Recorded[]>
>;

/** How a draft came out: code took it, or why not. */
const outcome = ({ checked }: Drafted): string =>
  checked === undefined ? 'no answer' : checked.ok ? 'taken' : checked.why;

const T = 'taken';
const FIGURE = 'a figure they never gave';
const NOT_IT = 'not an answer to it';

/*
 * What code made of each draft their AI wrote live, in the set's order. Q2 asks for a workflow
 * moved to automation, Q4 for an obstacle on the way to a goal, and each is tried first on the
 * story that shares most of its words: Nell's door bookings and her month with no missed
 * trailers, Ines's evaluation pipeline and "The overlapping data", Tomás's "Bids by rules". A
 * figure in their words they never confirmed as a chip is held back from the request, as Ines's
 * "two researchers" is, and a draft that says one anyway isn't taken (SPEC 4.14): Tomás's Q4 is
 * told in Spanish, whose "dos semanas" and "cinco días" aren't held back, and his draft says them
 * in English. Dana has no story of either, so her AI says the two tried don't answer them. Q7, Q9 to Q11, Q13 and Q14 ask what no note of theirs says (cold outreach, a senior role's
 * scope, the Nordic languages, design, a PhD or a Masters), so their AI says so of two notes and
 * the capture card asks. Of Ines's Q8, on how her experiences would make an impact, her AI says
 * her second note, on growing up bilingual, doesn't answer it. Her Q3 says "I therefore
 * organised", which the check on a job she's left reads as past.
 */
const OUTCOMES: Readonly<Record<string, readonly string[]>> = {
  Nell: [T, T, T, T, T, T, NOT_IT, T, NOT_IT, NOT_IT, NOT_IT, T, NOT_IT, NOT_IT],
  Dana: [T, NOT_IT, T, NOT_IT, T, T, NOT_IT, T, NOT_IT, NOT_IT, NOT_IT, T, NOT_IT, NOT_IT],
  Ines: [T, T, T, T, T, T, NOT_IT, NOT_IT, NOT_IT, NOT_IT, NOT_IT, T, NOT_IT, NOT_IT],
  Tomás: [T, T, T, FIGURE, T, T, NOT_IT, T, NOT_IT, NOT_IT, NOT_IT, T, NOT_IT, NOT_IT],
};

describe.runIf(RECORDED_ON_THIS_WORDING).each(PEOPLE)('$name', (person) => {
  let replay: Replay;
  let drafted: Drafted[];
  beforeAll(async () => {
    replay = replaying(RECORDED[person.name] ?? []);
    drafted = await draftedAll(person, (task) =>
      runTask(task, { connected: [replay], log: { record: () => Promise.resolve() } }),
    );
  });

  it('sends every request as it was sent live, and no other', () => {
    expect(replay.problems).toEqual([]);
    expect(replay.remaining()).toBe(0);
  });

  it('takes or refuses each draft as code did when it was recorded', () => {
    expect(drafted.map(({ question }) => question)).toEqual(FROM_THE_BANK);
    expect(drafted.map(outcome)).toEqual(OUTCOMES[person.name]);
  });
});

/*
 * While the replays above are off, the recordings answer the set as it was worded before, so a
 * request each person's drafting sends now isn't in them. Once they're recorded again this fails,
 * until `RECORDED_ON_THIS_WORDING` turns the replays back on.
 */
describe.skipIf(RECORDED_ON_THIS_WORDING)('the recordings, before they’re made again', () => {
  it.each(PEOPLE)('miss a request $name’s drafting sends now', async (person) => {
    const replay = replaying(RECORDED[person.name] ?? []);
    await draftedAll(person, (task) =>
      runTask(task, { connected: [replay], log: { record: () => Promise.resolve() } }),
    );
    expect(replay.problems).not.toEqual([]);
  });
});
