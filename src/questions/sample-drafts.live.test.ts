import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { describe, it } from 'vitest';
import { anthropic, DEFAULT_ANTHROPIC_MODEL } from '../ai/adapters/anthropic';
import type { Provider } from '../ai/provider';
import { recording, type Recorded } from '../ai/recorded';
import { runTask } from '../ai/run-task';
import type { Ask } from '../writing/rewrite';
import { opinionDrafted, whyDrafted } from './sample-card-drafting';
import { draftedAll } from './sample-drafting';
import { PEOPLE, type MadeUpPerson } from './made-up-people';
import type { RecordedFor } from './sample-taken';
import { byQuestion, sharedWording } from './shared-wording';
import { JUDGE_MODEL, toJudge, whoseWriting, type ToJudge } from './whose-writing';

/**
 * Recorded: the set's questions drafted live for each made-up person, with every
 * answer their AI gave kept in `fixtures/sample-drafts.json`, for `sample-drafts.test.ts` to replay
 * with no key; and the blind judge's answers on whose writing each answer code took
 * is, kept in `fixtures/whose-writing.json` for `sample-whose-writing.test.ts`, and on the wording
 * answers to one question share, kept in `fixtures/shared-wording.json` for
 * `sample-shared-wording.test.ts`. Opt-in as the adapters' live checks are: LIVE_CHECKS=1 runs it,
 * with the key read from LIVE_ENV_FILE (or .env at the repo root). The key is never printed or put
 * on a command line. Recorded again, a request sent as it was, to the same model, gets the answer
 * kept for it (`recording`), so only what changed is asked again; a fixture deleted is asked anew.
 */
function liveKey(): string | undefined {
  if (process.env['LIVE_CHECKS'] !== '1') return undefined;
  const file = process.env['LIVE_ENV_FILE'] ?? resolve(import.meta.dirname, '../../.env');
  if (!existsSync(file)) return undefined;
  return /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1]?.trim();
}

const key = liveKey();

const FIXTURE = resolve(import.meta.dirname, 'fixtures/sample-drafts.json');
const CARDS = resolve(import.meta.dirname, 'fixtures/sample-card-drafts.json');
const JUDGED = resolve(import.meta.dirname, 'fixtures/whose-writing.json');
const SHARED = resolve(import.meta.dirname, 'fixtures/shared-wording.json');

/** How many answers the judge is asked about at once. */
const AT_ONCE = 4;

/**
 * Each item judged live, `AT_ONCE` at a time, by the blind judge, with every answer it gave kept in
 * `file`. The items are the answers code took as recorded, as `of` gives them.
 */
async function judgedInto<T>(
  file: string,
  of: (answers: readonly ToJudge[]) => readonly T[],
  judged: (judge: Provider, item: T, at: number) => Promise<unknown>,
) {
  const read = (fixture: string) => JSON.parse(readFileSync(fixture, 'utf8')) as RecordedFor;
  const items = of(await toJudge(PEOPLE, { bank: read(FIXTURE), cards: read(CARDS) }));
  const kept = fromModel(keptIn(file) as readonly Recorded[] | undefined, JUDGE_MODEL);
  const judge = recording(anthropic({ id: 'judge', apiKey: key ?? '', model: JUDGE_MODEL }), kept);
  for (let at = 0; at < items.length; at += AT_ONCE) {
    await Promise.all(
      items.slice(at, at + AT_ONCE).map((item, offset) => judged(judge, item, at + offset)),
    );
  }
  await keep(file, inKeptOrder(judge.recorded, kept));
}

/** What `file` keeps, where it's been recorded. */
const keptIn = (file: string): unknown =>
  existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;

/** The answers `model` gave, of those kept, to be given again. */
const fromModel = (kept: readonly Recorded[] | undefined, model: string) =>
  (kept ?? []).filter((step) => step.model === model);

/**
 * What was recorded, the answers given again first, in the order they were kept, so a fixture
 * recorded again with nothing changed is as it was; then those asked, in the order they came.
 */
function inKeptOrder(recorded: readonly Recorded[], kept: readonly Recorded[]): Recorded[] {
  const at = new Map(kept.map((step, index) => [step, index]));
  const place = (step: Recorded) => at.get(step) ?? kept.length;
  return [...recorded].sort((one, other) => place(one) - place(other));
}

/** What was recorded, written to `file` as Prettier formats it. */
async function keep(file: string, recorded: unknown) {
  const options = (await resolveConfig(file)) ?? {};
  writeFileSync(file, await format(JSON.stringify(recorded), { ...options, parser: 'json' }));
}

/**
 * Every request each person's drafting sends, recorded with what their AI answered, kept in `file`:
 * each person's drafts one after another, as the panel writes them, the people at once.
 */
async function recorded(file: string, draft: (person: MadeUpPerson, ask: Ask) => Promise<unknown>) {
  const claude = anthropic({ id: 'live', apiKey: key ?? '' });
  const before = (keptIn(file) ?? {}) as Readonly<Record<string, readonly Recorded[]>>;
  const kept = await Promise.all(
    PEOPLE.map(async (person) => {
      const theirs = fromModel(before[person.name], DEFAULT_ANTHROPIC_MODEL);
      const live = recording(claude, theirs);
      await draft(person, (task) =>
        runTask(task, { connected: [live], log: { record: () => Promise.resolve() } }),
      );
      return [person.name, inKeptOrder(live.recorded, theirs)] as const;
    }),
  );
  await keep(file, Object.fromEntries(kept));
}

describe.runIf(key)('the set drafted live for the made-up people', () => {
  it('keeps every answer each person’s drafts got', { timeout: 1_800_000 }, () =>
    recorded(FIXTURE, draftedAll),
  );

  // Recorded on its own with `-t "cards got"`, so the drafts above aren't paid for again.
  it('keeps every answer each person’s cards got', { timeout: 1_800_000 }, () =>
    recorded(CARDS, async (person, ask) => {
      await whyDrafted(person, ask);
      await opinionDrafted(person, ask);
    }),
  );

  // The judges are each recorded on their own, with `-t "whose writing"` and `-t "wording"`, from
  // the drafts and cards as recorded above, so each is recorded again after them: their requests
  // hold the answers.
  it('keeps every answer the judge gave on whose writing each is', { timeout: 1_800_000 }, () =>
    judgedInto(
      JUDGED,
      (answers) => answers,
      (judge, { words }, at) => whoseWriting(judge, PEOPLE, words, at),
    ),
  );

  it('keeps every answer the judge gave on wording the answers share', { timeout: 1_800_000 }, () =>
    judgedInto(SHARED, byQuestion, (judge, answers, at) => sharedWording(judge, answers, at)),
  );
});
