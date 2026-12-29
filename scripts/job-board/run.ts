// Reads the employers' boards into the jobs they hold (`collect.ts`).
//
// Run: pnpm jobs:collect <folder>
// The folder holds `employers.json` (`known.ts`), which `pnpm jobs:find` makes. What their boards
// hold is written to `held/` beside it, by `keyOf`, and read back the next time, for the boards
// that can't be read then. Employers whose boards are gone are taken out of `employers.json`.
// It asks for three hours at most, those with jobs first (`due.ts`): the rest wait for the next run.
// Workable's employers come from its feed (`workable.ts`), new ones too, and only the boards of those
// not in it are asked. Himalayas, where many employers share one board, is read beside them into
// `himalayas.json` (`himalayas.ts`), and so is the New Grad list, into `new-grad.json`
// (`new-grad.ts`). What the feeds say of employers besides is written to `leads.json` (`leads.ts`), and
// what employers' own sites on a board say of being read to `robots-boards.json` (`robots-first.ts`).
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardAsker, type Ask } from './ask';
import { collect, heldNow, keyOf, together } from './collect';
import { dueNow } from './due';
import { readHimalayas } from './himalayas';
import { addLeads, readLeads } from './leads';
import { memorySaid } from './memory';
import { readNewGrad } from './new-grad';
import { robotsFirst } from './robots-first';
import { readHeld, readKnown, stillKnown, withNames, writeHeld, writeKnown } from './known';
import { fromWorkable, workableFeed, type Fed, type Feed } from './workable';

/** How long a run goes on asking: what it has read is written only once it's done. */
const LONGEST = 3 * 60 * 60 * 1000;

/** Reads the boards of a folder's employers, writes what they hold, and says how it went. */
export async function run(
  folder: string,
  asker: Ask = boardAsker(),
  now = Date.now(),
  feed: Feed = workableFeed,
): Promise<string> {
  const known = readKnown(folder);
  // Going on with none would empty what's held.
  if (known === undefined) throw new Error('No employers.json there: pnpm jobs:find makes it');
  const { ask, save } = robotsFirst(asker, folder, 'robots-boards.json', now);
  // One that's no longer among them wouldn't be read again, and its jobs would never close.
  const listed = new Set(known.map(keyOf));
  const before = new Map([...readHeld(folder)].filter(([key]) => listed.has(key)));

  // It's cut off after about a minute, and working out the boards' jobs would hold it up, so none is
  // asked until it's here.
  const text = feed();
  await text.catch(() => undefined);
  // The other boards needn't wait while Workable is asked whose jobs are in its feed. Without the
  // feed, its employers' boards are asked as any other's are.
  const others = dueNow(
    known.filter(({ board }) => board !== 'workable'),
    before,
    now,
  );
  let unread: string | undefined;
  const [fed, elsewhere] = await Promise.all([
    fromWorkable(() => text, before, ask).catch((error: unknown) => {
      unread = error instanceof Error ? error.message : 'unknown';
      return new Map<string, Fed>();
    }),
    collect(others, before, ask, now),
  ]);
  const fresh = [...fed.values()].filter(({ employer }) => !listed.has(keyOf(employer)));
  const employers = [...known, ...fresh.map(({ employer }) => employer)];
  const unfed = dueNow(
    known.filter((employer) => employer.board === 'workable' && !fed.has(keyOf(employer))),
    before,
    now,
  );
  const collected = together(elsewhere, await collect(unfed, before, ask, now));
  const { gone, failed } = collected;
  const asked = new Set([...others, ...unfed].map(keyOf));
  const left = [...before].filter(([key]) => !asked.has(key) && !fed.has(key));
  const fromFeed = [...fed].map(
    ([key, { jobs }]) => [key, heldNow(jobs, before.get(key), now)] as const,
  );
  const held = new Map([...left, ...collected.held, ...fromFeed]);
  writeHeld(folder, held);
  const companies = new Map([
    ...collected.companies,
    ...[...fed].map(([key, { employer }]) => [key, employer.company] as const),
  ]);
  const still = await withNames(
    stillKnown(employers, collected, before, now),
    { held, companies },
    ask,
  );
  writeKnown(folder, still);
  save();
  const fromTheFeed = [...fed].flatMap(([key, { site }]) =>
    site === undefined ? [] : [[key, site] as const],
  );
  // Workable's boards are asked where its feed hasn't their employers now. What it gave of them
  // before says more than their postings do.
  const told = readLeads(folder);
  const named = [...collected.sites].filter(
    ([key]) => !key.startsWith('workable:') || told.get(key)?.site === undefined,
  );
  addLeads(folder, new Map([...named, ...fromTheFeed].map(([key, site]) => [key, { site }])));

  const jobs = [...held.values()].flatMap((board) => board.jobs);
  const kept = [...failed.keys()].filter((key) => held.has(key)).length;
  const reasons = Map.groupBy(failed.keys(), (key) => failed.get(key) ?? '');
  return [
    `${String(employers.length)} employers, ${String(left.length)} left for later: ` +
      `${String(collected.held.size)} with a board, ` +
      `${String(gone.length)} gone (${String(employers.length - still.length)} taken out), ` +
      `${String(failed.size)} that couldn’t be read (${String(kept)} kept from before)`,
    unread === undefined
      ? `${String(fed.size)} in Workable’s feed, ${String(fresh.length)} of them new`
      : `Workable’s feed couldn’t be read: ${unread}`,
    `${String(jobs.length)} jobs`,
    ...[...reasons].map(
      ([why, keys]) => `  ${why}: ${String(keys.length)}, such as ${keys.slice(0, 3).join(', ')}`,
    ),
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds employers.json, and gets held/.');
    process.exit(2);
  }
  const ask = boardAsker(fetch, undefined, Date.now() + LONGEST);
  const said = await Promise.all([
    run(folder, ask),
    readHimalayas(folder, ask).catch(
      (error: unknown) => `Himalayas’ jobs are as they were: ${String(error)}`,
    ),
    readNewGrad(folder, ask).catch(
      (error: unknown) => `The New Grad list’s jobs are as they were: ${String(error)}`,
    ),
  ]);
  console.log([...said, memorySaid()].join('\n'));
}
